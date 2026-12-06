"""Ruleaza probele si tine regulile comune: numar de incercari, termen-limita,
o singura folosire si secretul care nu pleaca de pe server."""

from __future__ import annotations

import inspect
import math

from .errors import HttpError
from .shared import VERDICTS, combine_verdicts
from .store import iso_now


ECOU_MESSAGES = {'human': 'Likely human', 'bot': 'Likely automated', 'unclear': 'Inconclusive'}
MAX_INCONCLUSIVE_ATTEMPTS = 3


class ProbeState:
    def __init__(self):
        self.attempts = 0
        self.inconclusive = 0
        self.run = None
        self.result = None

    def remaining(self, max_attempts: int) -> dict:
        return {
            'attemptsLeft': max_attempts - (self.attempts - self.inconclusive),
            'inconclusiveAttemptsLeft': MAX_INCONCLUSIVE_ATTEMPTS - self.inconclusive,
        }


class Run:
    def __init__(self, deadline: int):
        self.deadline = deadline
        self.secret = {}
        self.busy = False


class Context:
    """Ce primeste o proba in `start` si `submit` (vezi server/probes/__init__.py)."""

    def __init__(self, **fields):
        self.__dict__.update(fields)


async def _result_of(value):
    return await value if inspect.isawaitable(value) else value


class Runner:
    def __init__(self, probes: dict, devices, store, config):
        self._probes = probes
        self._devices = devices
        self._store = store
        self._config = config
        self._memories = {}  # ce tine minte o proba de la o sesiune la alta, cat merge serverul
        self._banned = {}  # adresa -> pana cand nu mai primeste sesiuni, dupa un verdict "bot"

    def ban_left_ms(self, client) -> int:
        """Cat mai e blocata adresa. 0 = nu e blocata."""
        now = self._config.now()
        for key in [key for key, until in self._banned.items() if until <= now]:
            del self._banned[key]
        return max(0, self._banned.get(client, 0) - now)

    @staticmethod
    def _state_of(session, probe) -> ProbeState:
        state = session.probes.get(probe.id)
        if state is None:
            state = session.probes[probe.id] = ProbeState()
        return state

    def _context(self, session, probe, state: ProbeState, run: Run) -> Context:
        def message(kind, payload):
            return {'probe': probe.id, 'type': kind, 'payload': payload}

        return Context(
            attempt=state.attempts,
            secret=run.secret,
            now=self._config.now,
            send_to_device=lambda kind, payload: self._devices.send_to_device(session, message(kind, payload)),
            send_to_page=lambda kind, payload: self._devices.send_to_page(session, message(kind, payload)),
            brightness_playback=lambda play_id, completed_by=math.inf: self._devices.brightness_playback(session, play_id, completed_by),
            save=lambda record: self._store.save(probe.id, record),
            memory=self._memories.setdefault(probe.id, {}),
            log=self._config.log,
        )

    @staticmethod
    def _check_result(probe, result) -> dict:
        if not isinstance(result, dict) or result.get('verdict') not in VERDICTS:
            raise RuntimeError(f'Proba „{probe.id}” a întors un verdict necunoscut.')
        if probe.id == 'ecou':
            verdict = result['verdict']
            return {'verdict': verdict, 'message': ECOU_MESSAGES[verdict]}
        score = result.get('score')
        number = isinstance(score, (int, float)) and not isinstance(score, bool)
        if score is not None and not (number and 0 <= score <= 1):
            raise RuntimeError(f'Proba „{probe.id}”: scorul e un număr între 0 și 1 sau null.')
        details = result.get('details')
        return {'verdict': result['verdict'], 'score': score, 'details': {} if details is None else details}

    async def start(self, session, probe) -> dict:
        state = self._state_of(session, probe)
        # un verdict "bot" inchide sesiunea: nicio proba nu mai porneste
        if any(other.result and other.result['verdict'] == 'bot' for other in session.probes.values()):
            raise HttpError(403, 'access_denied', 'Acces refuzat: verificarea a detectat automatizare.')
        remaining = state.remaining(probe.max_attempts)
        if remaining['attemptsLeft'] <= 0:
            raise HttpError(429, 'no_attempts_left', 'Nu mai ai încercări la proba asta.')
        if remaining['inconclusiveAttemptsLeft'] <= 0:
            raise HttpError(429, 'no_inconclusive_attempts_left', 'Ai atins limita de rezultate neconcludente la proba asta.')
        needs_device = bool(getattr(probe, 'needs_device', False))
        if needs_device:
            device = self._devices.describe(session)
            if not device or not device['connected']:
                raise HttpError(409, 'device_required', 'Niciun dispozitiv legat. Proba are nevoie de dispozitivul pe care ești: trackpadul laptopului, prin helper, sau telefonul.')
            # conectat, dar inca nu poate reda proba: browserul nu vibreaza deloc (iPhone)
            # sau omul nu a atins inca ecranul
            if probe.id == 'brightness':
                if not device.get('brightness'):
                    raise HttpError(409, 'device_cannot_brightness',
                                    'Leagă helperul pornit cu npm run brightness, nu telefonul sau trackpadul.')
            elif not device['haptics']:
                raise HttpError(
                    409,
                    'device_cannot_vibrate',
                    'Dispozitivul legat nu poate vibra. Proba haptică merge pe trackpadul unui MacBook sau pe un telefon Android.',
                )
            if not device['ready']:
                raise HttpError(409, 'device_not_ready', 'Dispozitivul nu e pregătit. Dacă e un telefon, atinge pe el „Pregătește vibrațiile”.')
            # prea multe probe la rand fara un "human": cine ghiceste asteapta tot mai mult
            wait_ms = self._devices.cooldown_ms(session)
            if wait_ms > 0:
                wait = f'{math.ceil(wait_ms / 60_000)} min' if wait_ms >= 90_000 else f'{math.ceil(wait_ms / 1000)} s'
                raise HttpError(429, 'device_cooldown', f'Prea multe probe nereușite pe dispozitivul acesta. Mai încearcă peste {wait}.')

        # o pornire costa o incercare, recuperata doar la un verdict neconcludent
        state.attempts += 1
        run = Run(self._config.now() + probe.ttl_ms)
        state.run = run
        try:
            challenge = await _result_of(probe.start(self._context(session, probe, state, run)))
        except BaseException:
            if state.run is run:
                state.run = None
            state.attempts -= 1
            raise
        if needs_device:
            self._devices.run_started(session)
        return {
            'challenge': {} if challenge is None else challenge,
            'deadline': run.deadline,
            **state.remaining(probe.max_attempts),
        }

    async def submit(self, session, probe, payload) -> dict:
        state = self._state_of(session, probe)
        run = state.run
        now = self._config.now
        if run is None:
            raise HttpError(409, 'no_active_run', 'Proba nu e pornită.')
        if now() > run.deadline:
            state.run = None
            raise HttpError(410, 'expired', 'Timpul pentru proba asta a expirat.')
        if run.busy:
            raise HttpError(409, 'busy', 'Răspunsul anterior încă se verifică.')

        run.busy = True
        try:
            outcome = await _result_of(probe.submit(self._context(session, probe, state, run), payload))
        finally:
            run.busy = False
        if state.run is not run:
            raise HttpError(409, 'no_active_run', 'Proba a fost repornită între timp.')

        if isinstance(outcome, dict) and 'next' in outcome:
            return {
                'done': False,
                'challenge': outcome['next'],
                'deadline': run.deadline,
                **state.remaining(probe.max_attempts),
            }

        result = self._check_result(probe, outcome.get('result') if isinstance(outcome, dict) else None)
        finished_at = now()
        if probe.id != 'ecou':
            result['at'] = finished_at
        state.run = None  # secretul dispare odata cu proba: un raspuns, o singura data
        state.result = result
        if result['verdict'] == 'unclear':
            state.inconclusive += 1
            # la probele cu raspuns corect sau gresit, limita de greseli inseamna "bot"
            if getattr(probe, 'mistakes_to_bot', False) and state.inconclusive >= MAX_INCONCLUSIVE_ATTEMPTS:
                result['verdict'] = 'bot'
        if result['verdict'] == 'bot' and session.client and self._config.bot_ban_ms > 0:
            self._banned[session.client] = finished_at + self._config.bot_ban_ms
        if getattr(probe, 'needs_device', False) and result['verdict'] == 'human':
            self._devices.run_passed(session)
        try:
            self._store.log_result({
                'at': iso_now(finished_at),
                'probe': probe.id,
                'attempt': state.attempts,
                'verdict': result['verdict'],
                'score': result.get('score'),
            })
        except Exception as error:
            self._config.log(error)
        self._devices.notify_page(session.id)
        return {'done': True, 'result': result, **state.remaining(probe.max_attempts)}

    def describe(self, session) -> dict:
        """Sesiunea asa cum o vede pagina. Secretele probelor nu apar aici."""
        now = self._config.now()
        probes = []
        for probe in self._probes.values():
            state = self._state_of(session, probe)
            active = state.run is not None and now <= state.run.deadline
            probes.append({
                'id': probe.id,
                'title': probe.title,
                'description': probe.description,
                'needsDevice': bool(getattr(probe, 'needs_device', False)),
                'status': 'active' if active else 'done' if state.result else 'idle',
                **state.remaining(probe.max_attempts),
                'result': state.result,
            })
        return {
            'id': session.id,
            'expiresAt': session.expires_at,
            'device': self._devices.describe(session),
            'probes': probes,
            'verdict': combine_verdicts(probe['result']['verdict'] for probe in probes if probe['result']),
        }
