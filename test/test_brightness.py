import json
import secrets
import subprocess

import pytest

from harness import Clock
from server.shared import BRIGHTNESS_CODE_LENGTH as CODE_LENGTH
from server.shared import BRIGHTNESS_MAX_DIGIT as MAX_DIGIT
from server.shared import BRIGHTNESS_OBSERVE_MS as OBSERVE_MS
from server.shared import BRIGHTNESS_WINDOW_MS as WINDOW_MS
from trackpad_tools import NODE, ROOT

HELPER = {'brightness': True, 'haptics': False, 'name': 'Brightness (test)'}


class Setup:
    """Serviciul cu ceas fals, o sesiune si helperul de luminozitate legat prin cod."""

    @classmethod
    async def make(cls, boot, **settings) -> 'Setup':
        self = cls()
        self.clock = Clock()
        self.app = await boot(now=self.clock, **settings)
        self.id = (await self.app.session())['id']
        self.route = f'/sessions/{self.id}/probes/brightness'
        self.device = await self.app.device(HELPER)
        paired = await self.app.api('POST', f'/sessions/{self.id}/device', {'code': self.device.code})
        assert paired.status == 200
        await self.device.states.next()  # starea "legat"
        return self

    def start(self):
        return self.app.api('POST', f'{self.route}/start')

    def submit(self, digit):
        return self.app.api('POST', f'{self.route}/submit', {'digit': digit})

    async def state(self, play_id: str) -> dict:
        return (await self.app.api('GET', f'{self.route}/status?id={play_id}')).body

    def control(self, action, play_id, headers=None):
        return self.app.api('POST', f'{self.route}/control', {'action': action, 'id': play_id}, headers)

    async def played(self) -> dict:
        """Ce a primit helperul de redat: { id, digit }."""
        message = await self.device.messages.next()
        assert (message['probe'], message['type']) == ('brightness', 'play')
        return message['payload']

    async def complete(self, play_id: str, ok: bool = True) -> None:
        """Helperul confirma redarea; `call` asteapta pana cand serverul a primit-o."""
        await self.device.socket.call('device:brightness-complete', {'id': play_id, 'ok': ok})

    async def view(self) -> dict:
        return (await self.app.api('GET', f'/sessions/{self.id}')).body


async def test_dispozitivul_potrivit_si_codul_complet(boot):
    """brightness: telefonul e refuzat; redarea pleacă criptată, răspunsul așteaptă intervalul de observare"""
    clock = Clock()
    app = await boot(now=clock)
    phone = await app.device()
    sid = (await app.session())['id']
    route = f'/sessions/{sid}'
    assert (await app.api('POST', f'{route}/device', {'code': phone.code})).status == 200
    refused = await app.api('POST', f'{route}/probes/brightness/start')
    assert (refused.status, refused.body['error']) == (409, 'device_cannot_brightness')
    view = (await app.api('GET', route)).body
    assert next(probe for probe in view['probes'] if probe['id'] == 'brightness')['attemptsLeft'] == 3
    assert 'brightness' not in view['device']
    await app.api('DELETE', f'{route}/device')

    device = await app.device(HELPER)
    assert (await app.api('POST', f'{route}/device', {'code': device.code})).status == 200
    view = (await app.api('GET', route)).body
    assert view['device'] == {'name': 'Brightness (test)', 'connected': True, 'ready': True, 'haptics': False, 'brightness': True}
    # helperul de luminozitate nu poate reda proba haptica
    assert (await app.api('POST', f'{route}/probes/haptic/start')).body['error'] == 'device_cannot_vibrate'

    started = await app.api('POST', f'{route}/probes/brightness/start')
    assert started.status == 200
    challenge = started.body['challenge']
    assert challenge == {'playId': challenge['playId'], 'length': CODE_LENGTH, 'maxDigit': MAX_DIGIT, 'step': 1,
                         'observeMs': OBSERVE_MS, 'windowMs': WINDOW_MS}
    assert started.body['attemptsLeft'] == 2

    def submit(digit):
        return app.api('POST', f'{route}/probes/brightness/submit', {'digit': digit})

    for step in range(CODE_LENGTH):
        message = await device.messages.next()
        frame = await device.frames.next()
        assert message['probe'] == 'brightness'
        assert sorted(frame) == ['data', 'n']  # pe fir: doar cadrul criptat
        digit, play_id = message['payload']['digit'], message['payload']['id']
        assert 1 <= digit <= MAX_DIGIT
        assert json.dumps(started.body).count(str(play_id)) == 1  # pagina stie doar id-ul redarii
        assert (await submit(digit)).body['error'] == 'brightness_wait'
        await device.socket.call('device:brightness-complete', {'id': play_id, 'ok': True})
        # helperul a terminat, dar intervalul de observare nu: pagina tot asteapta
        assert (await submit(digit)).body['error'] == 'brightness_wait'
        clock.time += OBSERVE_MS + 100
        assert (await submit(0)).body['error'] == 'bad_payload'
        assert (await submit(MAX_DIGIT + 1)).body['error'] == 'bad_payload'
        answer = await submit(digit)
        assert answer.status == 200
        if step < CODE_LENGTH - 1:
            assert answer.body['done'] is False
        else:
            assert answer.body['result']['verdict'] == 'human'
            assert answer.body['result']['details'] == {'note': 'Codul a fost reprodus corect.'}
    assert (await app.api('GET', route)).body['verdict'] == 'human'


async def test_cifra_gresita(boot):
    """brightness: o cifră greșită dă „unclear”, fără să spună care era cea bună"""
    setup = await Setup.make(boot)
    assert (await setup.start()).status == 200
    played = await setup.played()
    await setup.complete(played['id'])
    setup.clock.time += OBSERVE_MS
    answer = await setup.submit(played['digit'] % MAX_DIGIT + 1)
    assert answer.body['result'] == {'verdict': 'unclear', 'score': 0, 'details': {'note': 'Codul nu a fost reprodus corect.'},
                                    'at': setup.clock.time}
    assert str(played['digit']) not in json.dumps(answer.body['result']['details'])


async def test_redare_esuata(boot):
    """brightness: o redare pe care helperul nu a confirmat-o nu poate da „human”"""
    setup = await Setup.make(boot)
    assert (await setup.start()).status == 200
    played = await setup.played()
    await setup.complete(played['id'], ok=False)
    setup.clock.time += OBSERVE_MS + 100
    answer = await setup.submit(played['digit'])
    assert answer.status == 200
    assert answer.body['result']['verdict'] == 'unclear'
    assert answer.body['result']['score'] is None


async def test_redare_neterminata_si_helper_pierdut(boot):
    """brightness: redarea neterminată la timp e anulată; fără helper, răspunsul corect nu ajunge"""
    setup = await Setup.make(boot)
    assert (await setup.start()).status == 200
    played = await setup.played()
    setup.clock.time += OBSERVE_MS
    answer = await setup.submit(played['digit'])
    assert answer.body['result']['verdict'] == 'unclear'
    assert await setup.device.messages.next() == {'probe': 'brightness', 'type': 'cancel', 'payload': {'id': played['id']}}

    # redarea anulata nu a fost confirmata: helperul inca e socotit ocupat
    busy = await setup.start()
    assert (busy.status, busy.body['error']) == (409, 'brightness_unavailable')
    await setup.complete(played['id'], ok=False)
    assert (await setup.start()).status == 200
    played = await setup.played()
    await setup.complete(played['id'])
    await setup.device.socket.close()
    setup.clock.time += OBSERVE_MS
    for _ in range(50):  # deconectarea ajunge la server pe alt drum decat cererea
        if not (await setup.view())['device']['connected']:
            break
        await setup.app.api('GET', '/info')
    answer = await setup.submit(played['digit'])
    assert answer.body['result']['verdict'] == 'unclear'


async def test_timpul_expirat_si_confirmarea_altcuiva(boot):
    """brightness: după fereastra de răspuns e „unclear”; confirmarea altui dispozitiv nu contează"""
    setup = await Setup.make(boot)
    other = await setup.app.device(HELPER)
    assert (await setup.start()).status == 200
    played = await setup.played()
    # alt helper, nelegat de sesiune, nu poate confirma redarea in locul celui legat
    await other.socket.call('device:brightness-complete', {'id': played['id'], 'ok': True})
    setup.clock.time += OBSERVE_MS + 1
    assert await setup.state(played['id']) == {'state': 'failed'}
    await setup.complete(played['id'])  # dupa intervalul de observare: prea tarziu
    assert (await setup.submit(played['digit'])).body['result']['verdict'] == 'unclear'

    assert (await setup.start()).status == 200
    played = await setup.played()
    await setup.complete(played['id'])
    setup.clock.time += WINDOW_MS + 1
    answer = await setup.submit(played['digit'])
    assert answer.body['result'] == {'verdict': 'unclear', 'score': None, 'details': {'note': 'Timpul a expirat.'},
                                    'at': setup.clock.time}


async def test_starea_ascunde_terminarea_timpurie(boot):
    """brightness: pagina nu află că helperul a terminat mai devreme; o confirmare târzie nu mai contează"""
    setup = await Setup.make(boot)
    assert (await setup.start()).status == 200
    played = await setup.played()
    assert await setup.state(played['id']) == {'state': 'observing'}
    await setup.complete(played['id'])
    assert await setup.state(played['id']) == {'state': 'observing'}
    assert await setup.state('alt-id') == {'state': 'failed'}
    setup.clock.time += OBSERVE_MS
    assert await setup.state(played['id']) == {'state': 'ready'}
    answer = await setup.submit(played['digit'])
    assert answer.body['result']['verdict'] == 'human'
    assert await setup.state(played['id']) == {'state': 'failed'}  # proba s-a incheiat

    assert (await setup.start()).status == 200
    late = await setup.played()
    setup.clock.time += OBSERVE_MS + 1
    assert await setup.state(late['id']) == {'state': 'failed'}
    await setup.complete(late['id'])
    assert await setup.state(late['id']) == {'state': 'failed'}
    assert (await setup.submit(late['digit'])).body['result']['verdict'] != 'human'
    status = await setup.app.api('GET', f"{setup.route}/status?id={late['id']}")
    assert status.headers['Cache-Control'] == 'no-store'


async def test_reinnoirea_si_anularea(boot):
    """brightness: reînnoirea și anularea țin doar de redarea în curs și doar de pagina serverului"""
    setup = await Setup.make(boot)
    started = await setup.start()
    assert started.status == 200
    play_id = started.body['challenge']['playId']
    assert (await setup.played())['id'] == play_id

    assert (await setup.control('cancel', 'vechi')).status == 204
    assert (await setup.control('lease', play_id)).status == 204
    assert await setup.device.messages.next() == {'probe': 'brightness', 'type': 'lease', 'payload': {'id': play_id}}
    bad = await setup.control('opreste', play_id)
    assert (bad.status, bad.body['error']) == (400, 'bad_payload')
    assert (await setup.control('lease', 7)).status == 400
    for headers in ({'Origin': 'https://alt-site.example'}, {'Sec-Fetch-Site': 'cross-site'}):
        foreign = await setup.control('cancel', play_id, headers)
        assert (foreign.status, foreign.body['error']) == (403, 'brightness_origin')
    own = await setup.control('lease', play_id, {'Origin': setup.app.url, 'Sec-Fetch-Site': 'same-origin'})
    assert own.status == 204
    assert (await setup.device.messages.next())['type'] == 'lease'

    assert (await setup.control('cancel', play_id)).status == 204
    assert await setup.device.messages.next() == {'probe': 'brightness', 'type': 'cancel', 'payload': {'id': play_id}}
    assert (await setup.submit(1)).body['error'] == 'no_active_run'
    assert (await setup.control('lease', play_id)).status == 204  # redarea nu mai exista: nimic de trimis
    assert setup.device.messages.count() == 0
    missing = await setup.app.api('POST', '/sessions/nu-exista/probes/brightness/control', {'action': 'lease', 'id': play_id})
    assert (missing.status, missing.body['error']) == (404, 'session_not_found')


async def test_helperul_local_se_leaga_singur(boot):
    """brightness local: se leagă singur doar helperul care știe tokenul, nu telefonul și nu un impostor"""
    token = secrets.token_hex(32)
    app = await boot(brightness_local_token=token)
    session = await app.session()
    route = f"/sessions/{session['id']}/probes/brightness/start"
    await app.device()  # un telefon obisnuit
    await app.device({**HELPER, 'localToken': '0' * 64})
    await app.device({**HELPER, 'localToken': token.upper()})
    await app.device(HELPER)
    refused = await app.api('POST', route)
    assert (refused.status, refused.body['error']) == (409, 'brightness_local_unavailable')

    helper = await app.device({**HELPER, 'localToken': token})
    # doar pagina deschisa pe acest calculator, la adresa lui locala, are voie la ecran
    for headers in ({'Origin': 'https://example.com'}, {'Sec-Fetch-Site': 'cross-site'}, {'Sec-Fetch-Site': 'same-site'},
                    {'Host': 'verificare.example.com'}, {'Host': 'localhost.example.com:3000'}):
        blocked = await app.api('POST', route, headers=headers)
        assert (blocked.status, blocked.body['error']) == (403, 'brightness_local_only'), headers
    assert helper.messages.count() == 0

    started = await app.api('POST', route, headers={'Origin': app.url, 'Sec-Fetch-Site': 'same-origin'})
    assert started.status == 200
    assert 'digit' not in started.body['challenge']
    assert (await helper.messages.next())['probe'] == 'brightness'
    view = (await app.api('GET', f"/sessions/{session['id']}")).body
    assert view['device']['brightness'] is True

    # cat timp reda pentru o sesiune, alta nu il poate lua
    other = await app.session()
    taken = await app.api('POST', f"/sessions/{other['id']}/probes/brightness/start")
    assert (taken.status, taken.body['error']) == (409, 'brightness_local_busy')
    again = await app.api('POST', route)  # aceeasi sesiune: helperul e deja al ei, dar inca reda
    assert (again.status, again.body['error']) == (409, 'brightness_unavailable')


async def test_helperul_local_doar_in_demo(boot):
    """brightness local: pe un server de producție, pagina nu poate porni helperul local"""
    token = secrets.token_hex(32)
    app = await boot(brightness_local_token=token, production=True)
    session = await app.session()
    await app.device({**HELPER, 'localToken': token})
    blocked = await app.api('POST', f"/sessions/{session['id']}/probes/brightness/start")
    assert (blocked.status, blocked.body['error']) == (403, 'brightness_local_only')


@pytest.mark.skipif(NODE is None, reason='are nevoie de Node')
def test_programul_helperului():
    """helperul: numărul cerut de scăderi, la momente alese la întâmplare, în aceeași durată totală"""
    script = """
      import * as shared from './shared/brightness.js';
      import { makeSchedule } from './helpers/brightness/schedule.js';
      const runs = [];
      for (let digit = 1; digit <= shared.MAX_DIGIT; digit++) for (let trial = 0; trial < 80; trial++) runs.push([digit, makeSchedule(digit)]);
      console.log(JSON.stringify({ shared: { ...shared }, runs }));
    """
    done = subprocess.run([NODE, '--input-type=module', '-e', script], cwd=ROOT, capture_output=True, text=True, timeout=60)
    assert done.returncode == 0, done.stderr
    out = json.loads(done.stdout)
    shared = out['shared']
    assert shared['OBSERVE_MS'] == OBSERVE_MS == 7000
    assert shared['MAX_DIGIT'] == MAX_DIGIT == 9
    assert shared['PLAYBACK_ACK_MS'] < OBSERVE_MS
    assert 2 * (shared['GAP_MS'] + shared['PULSE_MS']) > 1000
    ends, patterns = set(), set()
    for digit, schedule in out['runs']:
        slots = schedule['slots']
        ends.add(schedule['end'])
        patterns.add(json.dumps(slots))
        assert sum(1 for slot in slots if slot['active']) == digit
        assert schedule['end'] < shared['PLAYBACK_ACK_MS']
        assert schedule['minGap'] == shared['GAP_MS']
        for before, after in zip(slots, slots[1:]):
            assert after['start'] - before['start'] - before['duration'] >= shared['GAP_MS']
    assert len(ends) == 1  # durata totala nu spune nimic despre numar
    assert len(patterns) > 1
