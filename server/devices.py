"""Canalul in timp real. Doua feluri de conexiuni:

  pagina        stie id-ul sesiunii; primeste "session:update" si mesajele probelor pentru pagina
  dispozitivul  telefon sau helper; primeste mesajele probelor pentru dispozitiv

Dispozitivul se conecteaza singur si afiseaza un cod scurt. Omul tasteaza codul in pagina
si asa il leaga de sesiune. Dispozitivul nu afla niciodata id-ul sesiunii, iar pagina nu
primeste niciodata ce i se trimite dispozitivului.

Pregatit = poate reda probele. Dispozitivul trimite 'device:ready' (telefonul abia dupa ce
omul atinge ecranul, altfel browserul nu il lasa sa vibreze). Starea se pierde la deconectare.

Legare prin QR: pagina cere un link de legare (/device/#pair=<token>). Telefonul care il
deschide trimite 'device:pair' cu tokenul si e legat direct, fara cod tastat.
Tokenul merge o singura data si expira.

haptics: false la conectare = browserul nu poate vibra (iPhone). Nu ajunge niciodata pregatit,
iar pagina spune de ce.

Cine e dispozitiv: identitatea e o cheie publica P-256, nu un secret trimis pe fir.
  - la conectare dispozitivul dovedeste ca are cheia privata ('device:challenge')
  - doar cheile inscrise sunt primite; inscrierea cere cheia de inscriere a serverului
  - mesajele probelor si starea (cu codul de legare) pleaca criptate pentru cheia
    dispozitivului (server/channel.py)
Un program fara cheie inscrisa nu poate primi cifrele, nici daca asculta reteaua.

Frana la ghicit: fiecare pornire de proba se numara pe dispozitiv. Dupa cateva porniri fara
un "human", urmatoarea asteapta, de fiecare data de doua ori mai mult.
"""

from __future__ import annotations

import asyncio
import hmac
import math
import re
import secrets
import time

from socketio.exceptions import ConnectionRefusedError as Refused

from .channel import Handshake, parse_public_key
from .config import LOCAL_ADDRESSES
from .errors import HttpError
from .shared import VERSION

CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'  # fara 0/O si 1/I/L
CODE_LENGTH = 4
PAIR_LINK_TTL_MS = 10 * 60_000
HANDSHAKE_MS = 10_000  # cat asteptam dovada dupa conectare
HANG_UP_GRACE_MS = 2000  # cat ii lasam clientului sa inchida singur dupa ramas-bun

_NOTHING = object()
_LOCAL_TOKEN = re.compile(r'[a-f0-9]{64}')


def page_room(session_id: str) -> str:
    return f'page:{session_id}'


def clean_name(name) -> str:
    text = re.sub(r'[\x00-\x1f\x7f]', '', name).strip()[:40] if isinstance(name, str) else ''
    return text or 'Dispozitiv'


class Device:
    def __init__(self, device_id: str, name: str):
        self.id = device_id
        self.name = name
        self.code = None  # codul de legare, cat timp nu e legat
        self.sid = None  # conexiunea curenta
        self.session_id = None
        self.ready = False
        self.haptics = True
        self.brightness = False  # helperul de luminozitate
        self.local_brightness = False  # ... pornit de lansatorul local
        self.brightness_run = None  # redarea in curs: { id, session_id, status, completed_at }


class _Connection:
    def __init__(self, role: str):
        self.role = role
        self.session_id = None  # pagina
        self.key = None  # dispozitiv
        self.device_id = None
        self.name = ''
        self.haptics = True
        self.brightness = False
        self.local_brightness = False
        self.seal = None  # pus la primire: pana atunci dispozitivul nu e legat de nimic


class Devices:
    def __init__(self, sio, sessions, enrollment, config):
        self._sio = sio
        self._sessions = sessions
        self._enrollment = enrollment
        self._config = config
        self._devices = {}  # id -> Device
        self._pair_links = {}  # token -> (session_id, expires_at)
        self._strikes = {}  # id -> (count, at): porniri de proba de la ultimul "human"
        self._connections = {}  # sid -> _Connection
        self._waiting = {}  # sid -> confirmari asteptate
        self._queue = None  # ce pleaca spre clienti, in ordine
        self._sender = None
        self._hanging = set()  # conexiuni care asteapta sa fie inchise
        self.handshake_ms = HANDSHAKE_MS

        sio.on('connect', self._on_connect)
        sio.on('disconnect', self._on_disconnect)
        sio.on('device:release', self._on_release)
        sio.on('device:pair', self._on_pair)
        sio.on('device:ready', self._on_ready)
        sio.on('device:brightness-complete', self._on_brightness_complete)
        sessions.on_remove(self._session_removed)

    # ── Ce pleaca spre clienti ─────────────────────────────────────────────────
    # Starea se schimba pe loc; mesajele pleaca apoi, in ordinea in care au fost facute.
    # Ordinea conteaza: cadrele criptate sunt numarate.

    def _post(self, *action) -> None:
        if self._queue is None:
            self._queue = asyncio.Queue()
            self._sender = asyncio.ensure_future(self._send_loop())
        self._queue.put_nowait(action)

    def _emit(self, event: str, data, to: str) -> None:
        self._post('emit', event, data, to)

    def _drop(self, sid: str) -> None:
        self._post('drop', sid)

    async def _send_loop(self) -> None:
        while True:
            action = await self._queue.get()
            try:
                if action[0] == 'emit':
                    _, event, data, to = action
                    if data is _NOTHING:
                        await self._sio.emit(event, to=to)
                    else:
                        await self._sio.emit(event, data, to=to)
                else:
                    sid = action[1]
                    transport = self._sio.manager.eio_sid_from_sid(sid, '/')
                    await self._sio.disconnect(sid)
                    if transport:
                        task = asyncio.ensure_future(self._hang_up(transport))
                        self._hanging.add(task)
                        task.add_done_callback(self._hanging.discard)
            except Exception as error:  # un client stricat nu opreste restul
                self._config.log(error)
            finally:
                self._queue.task_done()

    async def _hang_up(self, transport: str) -> None:
        """Inchide si conexiunea de dedesubt. Clientul primeste intai ramas-bunul si o inchide el;
        daca nu o face, o inchide serverul. Inchisa pe loc, o cerere aflata inca pe drum (printr-un
        tunel) ar primi o eroare, iar clientul ar lua-o drept pana si s-ar reconecta."""
        try:
            deadline = time.monotonic() + HANG_UP_GRACE_MS / 1000
            while transport in self._sio.eio.sockets and time.monotonic() < deadline:
                await asyncio.sleep(0.05)
            if transport in self._sio.eio.sockets:
                await asyncio.wait_for(self._sio.eio.disconnect(transport), 5)
        except Exception:
            pass

    async def flush(self) -> None:
        """Asteapta pana cand tot ce era de trimis a plecat spre clienti."""
        if self._queue is not None:
            await self._queue.join()

    async def close(self) -> None:
        for task in list(self._hanging):
            task.cancel()
        if self._sender is not None:
            self._sender.cancel()
            self._sender = None
            self._queue = None

    async def _ask(self, sid: str, event: str, payload, ms: int):
        """Trimite `event` si asteapta confirmarea. Renunta la timp sau cand conexiunea pleaca."""
        future = asyncio.get_running_loop().create_future()

        def confirmed(*reply):
            if not future.done():
                future.set_result(reply[0] if reply else None)

        waiting = self._waiting.setdefault(sid, set())
        waiting.add(future)
        try:
            await self._sio.emit(event, payload, to=sid, callback=confirmed)
            return await asyncio.wait_for(future, ms / 1000)
        finally:
            waiting.discard(future)

    # ── Starea dispozitivelor ──────────────────────────────────────────────────

    def _new_code(self) -> str:
        while True:
            code = ''.join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
            if all(device.code != code for device in self._devices.values()):
                return code

    def _tell(self, device: Device) -> None:
        """Criptat ca mesajele probelor: cine asculta reteaua nu afla codul de legare."""
        connection = self._connections.get(device.sid)
        if connection is None or connection.seal is None:
            return
        state = {'paired': device.session_id is not None, 'code': device.code, 'name': device.name}
        self._emit('device:state', connection.seal('device:state', state), device.sid)

    def notify_page(self, session_id: str) -> None:
        """Pagina isi reciteste sesiunea prin HTTP cand primeste semnalul."""
        self._emit('session:update', _NOTHING, page_room(session_id))

    def _bind(self, device: Device, session) -> None:
        device.session_id = session.id
        device.code = None
        session.device_id = device.id
        self._tell(device)
        self.notify_page(session.id)

    def _unbind(self, device: Device) -> None:
        """Desface legatura. Dispozitivul conectat primeste un cod nou; cel deconectat e uitat."""
        session_id = device.session_id
        if session_id is None:
            return
        device.session_id = None
        session = self._sessions.get(session_id)
        if session is not None and session.device_id == device.id:
            session.device_id = None
        if device.sid is not None:
            device.code = self._new_code()
            self._tell(device)
        else:
            self._devices.pop(device.id, None)
        self.notify_page(session_id)

    def _pair_by_link(self, device: Device, token):
        """Leaga dispozitivul de sesiunea din linkul QR. Intoarce un cod de eroare sau None."""
        link = self._pair_links.pop(token, None) if isinstance(token, str) else None  # o singura folosire
        session = self._sessions.get(link[0]) if link and link[1] > self._config.now() else None
        if session is None:
            return 'pair_link_expired'
        if device.session_id == session.id:
            return None
        if session.device_id in self._devices:
            return 'device_already_bound'
        self._unbind(device)  # scanarea muta telefonul de pe o sesiune veche pe cea noua
        self._bind(device, session)
        return None

    def _session_removed(self, session) -> None:
        device = self._devices.get(session.device_id)
        if device is not None:
            self._unbind(device)

    # ── Conexiuni ──────────────────────────────────────────────────────────────

    async def _on_connect(self, sid, environ, auth=None):
        auth = auth if isinstance(auth, dict) else {}
        role = auth.get('role')
        if role == 'page':
            session = self._sessions.get(auth.get('sessionId'))
            if session is None:
                raise Refused('session_not_found')
            connection = _Connection('page')
            connection.session_id = session.id
            self._connections[sid] = connection
            await self._sio.enter_room(sid, page_room(session.id))
            return
        if role == 'device':
            # Aceeasi cheie inseamna acelasi dispozitiv la reconectare. Dovada vine in _admit().
            version = auth.get('v')
            current = isinstance(version, (int, float)) and not isinstance(version, bool) and version == VERSION
            key = parse_public_key(auth.get('publicKey')) if current else None
            if key is None:
                raise Refused('bad_device_key')
            connection = _Connection('device')
            connection.key = key
            connection.device_id = key.id
            connection.name = clean_name(auth.get('name'))
            connection.brightness = auth.get('brightness') is True
            connection.local_brightness = connection.brightness and self._local_helper(environ, auth.get('localToken'))
            # helperii care nu spun nimic pot vibra; cel de luminozitate nu
            connection.haptics = not connection.brightness and auth.get('haptics') is not False
            self._connections[sid] = connection
            # dupa ce conectarea e confirmata: abia atunci clientul asculta
            self._sio.start_background_task(self._admit_safely, sid, connection)
            return
        raise Refused('bad_role')

    def _local_helper(self, environ, given) -> bool:
        """Doar helperul pornit de lansatorul local stie tokenul acestei porniri."""
        token = self._config.brightness_local_token
        request = environ.get('aiohttp.request') if isinstance(environ, dict) else None
        return (
            request is not None and request.remote in LOCAL_ADDRESSES
            and isinstance(token, str) and _LOCAL_TOKEN.fullmatch(token) is not None
            and isinstance(given, str) and _LOCAL_TOKEN.fullmatch(given) is not None
            and hmac.compare_digest(token, given)
        )

    async def _admit_safely(self, sid: str, connection: _Connection) -> None:
        try:
            await self._admit(sid, connection)
        except Exception as error:
            self._config.log(error)

    async def _admit(self, sid: str, connection: _Connection) -> None:
        """Primeste dispozitivul doar daca dovedeste ca are cheia privata si e inscris
        (sau se inscrie acum, cu cheia de inscriere). Pana atunci nu e legat de nimic."""
        key = connection.key

        def refuse(error: str) -> None:
            self._emit('device:refused', {'error': error}, sid)
            self._drop(sid)

        try:
            handshake = Handshake(key)
            challenge = {**handshake.challenge, 'enrolled': self._enrollment.has(key)}
            reply = await self._ask(sid, 'device:challenge', challenge, self.handshake_ms)
        except Exception:
            refuse('handshake_failed')  # fara raspuns la timp
            return
        if self._connections.get(sid) is not connection:
            return
        if not handshake.proves(reply):
            refuse('bad_proof')
            return
        if not self._enrollment.has(key):
            if not handshake.enrolls(reply, self._enrollment.key):
                refuse('bad_enroll_key' if isinstance(reply, dict) and 'enroll' in reply else 'not_enrolled')
                return
            if not self._enrollment.add(key, connection.name):
                refuse('too_many_devices')
                return
        connection.seal = handshake.seal
        self._attach(sid, connection)

    def _attach(self, sid: str, connection: _Connection) -> None:
        device = self._devices.get(connection.device_id)
        if device is None:
            device = Device(connection.device_id, connection.name)
            self._devices[device.id] = device
        # Acelasi dispozitiv deschis a doua oara: ramane ultima conexiune.
        previous = device.sid
        device.sid = sid
        device.name = connection.name
        device.haptics = connection.haptics
        device.brightness = connection.brightness
        device.local_brightness = connection.local_brightness
        device.brightness_run = None
        device.ready = False  # conexiune noua: asteptam din nou 'device:ready'
        if previous is not None and previous != sid:
            self._drop(previous)

        if device.session_id is not None and self._sessions.get(device.session_id) is None:
            self._unbind(device)
        if device.session_id is None and device.code is None:
            device.code = self._new_code()
        self._tell(device)
        if device.session_id is not None:
            self.notify_page(device.session_id)

    def _admitted(self, sid: str):
        """Dispozitivul primit pe conexiunea aceasta, sau None."""
        connection = self._connections.get(sid)
        if connection is None or connection.role != 'device' or connection.seal is None:
            return None
        return self._devices.get(connection.device_id)

    async def _on_disconnect(self, sid, *reason):
        connection = self._connections.pop(sid, None)
        for future in self._waiting.pop(sid, ()):
            if not future.done():
                future.set_exception(ConnectionError('disconnected'))
        if connection is None or connection.role != 'device' or connection.seal is None:
            return
        device = self._devices.get(connection.device_id)
        if device is None or device.sid != sid:
            return
        device.sid = None
        device.ready = False
        device.brightness_run = None
        # Legatura ramane, ca un telefon care a adormit sa poata reveni in aceeasi sesiune.
        if device.session_id is None:
            self._devices.pop(device.id, None)
        else:
            self.notify_page(device.session_id)

    async def _on_release(self, sid, *args):
        device = self._admitted(sid)
        if device is not None:
            self._unbind(device)

    async def _on_pair(self, sid, token=None, *args):
        device = self._admitted(sid)
        error = self._pair_by_link(device, token) if device is not None and device.sid == sid else 'stale_connection'
        return {'ok': False, 'error': error} if error else {'ok': True}

    async def _on_ready(self, sid, *args):
        device = self._admitted(sid)
        if device is None or device.sid != sid:
            return None
        device.ready = True
        if device.session_id is not None:
            self.notify_page(device.session_id)
        return True  # confirmarea: testele asteapta dupa ea

    async def _on_brightness_complete(self, sid, message=None, *args):
        """Helperul spune ca a terminat redarea. Conteaza doar pentru redarea in curs, o singura data."""
        device = self._admitted(sid)
        run = device.brightness_run if device is not None and device.sid == sid and device.brightness else None
        if run is None or run['status'] != 'pending' or not isinstance(message, dict) or message.get('id') != run['id']:
            return
        run['status'] = 'ok' if message.get('ok') is True else 'failed'
        run['completed_at'] = self._config.now()

    # ── Pentru rute si pentru probe ────────────────────────────────────────────

    def pair(self, session, raw_code) -> None:
        """Leaga de sesiune dispozitivul care afiseaza codul dat."""
        if session.device_id in self._devices:
            raise HttpError(409, 'device_already_bound', 'Sesiunea are deja un dispozitiv legat.')
        session.pair_tries += 1
        if session.pair_tries > self._config.max_pair_tries:
            raise HttpError(429, 'too_many_pair_tries', 'Prea multe coduri încercate. Pornește o sesiune nouă.')
        code = re.sub(r'[^A-Z0-9]', '', raw_code.upper()) if isinstance(raw_code, str) else ''
        device = next(
            (item for item in self._devices.values() if item.code is not None and item.code == code and item.sid),
            None,
        )
        if device is None:
            raise HttpError(404, 'device_not_found', 'Cod greșit sau dispozitiv deconectat.')
        self._bind(device, session)

    def pair_link(self, session) -> dict:
        """Token nou pentru linkul de legare din QR. Unul singur pe sesiune: cel vechi nu mai merge."""
        time = self._config.now()
        for token in [t for t, (sid, expires_at) in self._pair_links.items() if sid == session.id or expires_at <= time]:
            del self._pair_links[token]
        token = secrets.token_urlsafe(16)
        self._pair_links[token] = (session.id, time + PAIR_LINK_TTL_MS)
        return {'token': token, 'ttlMs': PAIR_LINK_TTL_MS}

    def release(self, session) -> None:
        """Pagina renunta la dispozitivul legat. Daca e conectat, primeste un cod nou de legare."""
        device = self._devices.get(session.device_id)
        if device is not None:
            self._unbind(device)
        session.device_id = None

    def transfer(self, origin, target) -> None:
        """Muta dispozitivul de pe o sesiune pe urmatoarea sesiune a aceluiasi browser."""
        device = self._devices.get(origin.device_id)
        if device is None:
            return
        origin.device_id = None
        self._bind(device, target)
        self.notify_page(origin.id)

    def describe(self, session):
        device = self._devices.get(session.device_id)
        if device is None:
            return None
        connected = device.sid is not None
        view = {'name': device.name, 'connected': connected, 'ready': connected and device.ready, 'haptics': device.haptics}
        if device.brightness:
            view['brightness'] = True
        return view

    @staticmethod
    def _run_of(session, probe_id: str):
        state = session.probes.get(probe_id) if session is not None else None
        return state.run if state is not None else None

    def auto_pair_brightness(self, session) -> None:
        """Leaga de sesiune helperul local de luminozitate, fara cod: e pe acelasi calculator cu pagina."""
        candidates = [
            device for device in self._devices.values()
            if device.local_brightness and device.brightness and device.sid is not None and device.ready
        ]
        if len(candidates) != 1:
            raise HttpError(409, 'brightness_local_unavailable',
                            'Helperul local nu este pregătit. Verifică terminalul npm run dev și suportul ecranului.')
        target = candidates[0]
        if target.session_id == session.id and session.device_id == target.id:
            return
        now = self._config.now()
        if target.brightness_run is not None and target.brightness_run['status'] == 'pending':
            raise HttpError(409, 'brightness_local_busy', 'Helperul redă deja o secvență.')
        previous_run = self._run_of(self._sessions.get(target.session_id), 'brightness')
        if previous_run is not None and previous_run.deadline > now:
            raise HttpError(409, 'brightness_local_busy', 'O altă verificare prin lumină este încă activă.')
        old = self._devices.get(session.device_id)
        old_run = self._run_of(session, 'haptic')
        if old is not None and old_run is not None and old_run.deadline > now:
            raise HttpError(409, 'brightness_local_busy', 'Încheie mai întâi proba haptică activă.')
        if old is not None:
            self._unbind(old)
        self._unbind(target)
        self._bind(target, session)

    def brightness_playback(self, session, play_id, completed_by=math.inf) -> str:
        """Ce s-a ales de redarea `play_id` pe dispozitivul sesiunii: 'pending', 'ok', 'failed'
        sau 'lost'. O confirmare sosita dupa `completed_by` nu mai conteaza: 'failed'."""
        device = self._devices.get(session.device_id)
        run = device.brightness_run if device is not None and device.sid is not None else None
        if run is None or run['id'] != play_id or run['session_id'] != session.id:
            return 'lost'
        completed_at = run.get('completed_at')
        if completed_at is not None and completed_at > completed_by:
            return 'failed'
        return run['status']

    def send_to_device(self, session, message) -> bool:
        """Intoarce False daca sesiunea nu are un dispozitiv conectat."""
        device = self._devices.get(session.device_id)
        connection = self._connections.get(device.sid) if device is not None else None
        if connection is None or connection.seal is None:
            return False
        if message.get('probe') == 'brightness' and message.get('type') == 'play':
            # o singura redare o data, si numai pe helperul de luminozitate
            busy = device.brightness_run is not None and device.brightness_run['status'] == 'pending'
            if not device.brightness or not device.ready or busy:
                return False
            device.brightness_run = {'id': message['payload']['id'], 'session_id': session.id, 'status': 'pending'}
        self._emit('probe', connection.seal('probe', message), device.sid)  # criptat: doar dispozitivul il poate citi
        return True

    def send_to_page(self, session, message) -> None:
        self._emit('probe', message, page_room(session.id))

    def cooldown_ms(self, session) -> int:
        """Cat mai are de asteptat dispozitivul sesiunii pana la urmatoarea proba, in ms."""
        entry = self._strikes.get(session.device_id)
        config = self._config
        if entry is None or entry[0] < config.device_free_runs:
            return 0
        count, at = entry
        wait = min(config.device_cooldown_ms * 2 ** (count - config.device_free_runs), config.device_cooldown_max_ms)
        return max(0, at + wait - config.now())

    def run_started(self, session) -> None:
        """O proba a pornit pe dispozitivul sesiunii."""
        if session.device_id is None:
            return
        count = self._strikes.get(session.device_id, (0, 0))[0] + 1
        self._strikes[session.device_id] = (count, self._config.now())

    def run_passed(self, session) -> None:
        """Proba a confirmat un om: dispozitivul porneste din nou de la zero."""
        self._strikes.pop(session.device_id, None)
