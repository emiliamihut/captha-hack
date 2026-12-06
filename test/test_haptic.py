import json

from harness import Clock, haptic_of, pulses, wait
from server.shared import CODE_LENGTH, GAP_MS, LEAD_MS, MAX_DIGIT, PULSE_MS, WINDOW_MS, digit_pattern, play_ms

PHONE = 'Telefon de test'


class Setup:
    """Serviciul cu ceas fals, o sesiune si un dispozitiv legat (pregatit, daca `ready`)."""

    @classmethod
    async def make(cls, boot, ready: bool = True) -> 'Setup':
        self = cls()
        self.clock = Clock()
        self.app = await boot(now=self.clock)
        self.id = (await self.app.session())['id']
        self.device = await self.app.device(ready=ready)
        paired = await self.app.api('POST', f'/sessions/{self.id}/device', {'code': self.device.code})
        assert paired.status == 200
        await self.device.states.next()  # starea "legat"
        return self

    def start(self):
        return self.app.api('POST', f'/sessions/{self.id}/probes/haptic/start')

    def submit(self, body):
        return self.app.api('POST', f'/sessions/{self.id}/probes/haptic/submit', body)

    async def view(self) -> dict:
        return (await self.app.api('GET', f'/sessions/{self.id}')).body


def next_step(step: int, started) -> dict:
    """Raspunsul paginii dupa o cifra care nu e ultima: acelasi, oricare ar fi cifra."""
    return {
        'done': False,
        'challenge': {'length': CODE_LENGTH, 'maxDigit': MAX_DIGIT, 'step': step, 'windowMs': WINDOW_MS},
        'deadline': started.body['deadline'],
        'attemptsLeft': started.body['attemptsLeft'],
        'inconclusiveAttemptsLeft': started.body['inconclusiveAttemptsLeft'],
    }


def test_tiparul():
    """tiparul: pauza de pregătire, apoi câte un puls scurt pentru fiecare unitate"""
    assert digit_pattern(1) == [0, LEAD_MS, PULSE_MS]
    assert digit_pattern(3) == [0, LEAD_MS, PULSE_MS, GAP_MS, PULSE_MS, GAP_MS, PULSE_MS]
    for digit in range(1, MAX_DIGIT + 1):
        pattern = digit_pattern(digit)
        assert pulses(pattern) == digit
        assert sum(pattern) == play_ms(digit)
    # aceeasi fereastra pentru orice cifra; incape si cea mai lunga redare
    assert play_ms(MAX_DIGIT) < WINDOW_MS


async def test_fara_dispozitiv(boot):
    """haptic: fără dispozitiv nu pornește și nu consumă încercări"""
    app = await boot()
    sid = (await app.session())['id']
    refused = await app.api('POST', f'/sessions/{sid}/probes/haptic/start')
    assert refused.status == 409
    assert refused.body['error'] == 'device_required'
    view = (await app.api('GET', f'/sessions/{sid}')).body
    assert haptic_of(view)['attemptsLeft'] == 3


async def test_browser_care_nu_vibreaza(boot):
    """haptic: un browser care nu poate vibra (iPhone) → device_cannot_vibrate, fără încercare consumată"""
    app = await boot()
    sid = (await app.session())['id']
    phone = await app.device({'haptics': False}, ready=False)
    assert (await app.api('POST', f'/sessions/{sid}/device', {'code': phone.code})).status == 200

    async def view():
        return (await app.api('GET', f'/sessions/{sid}')).body

    assert (await view())['device'] == {'name': PHONE, 'connected': True, 'ready': False, 'haptics': False}

    # nici daca anunta ca e pregatit
    await phone.socket.call('device:ready', {})
    refused = await app.api('POST', f'/sessions/{sid}/probes/haptic/start')
    assert refused.status == 409
    assert refused.body['error'] == 'device_cannot_vibrate'
    assert haptic_of(await view())['attemptsLeft'] == 3


async def test_dispozitiv_nepregatit(boot):
    """haptic: dispozitiv conectat, dar nepregătit → device_not_ready, fără încercare consumată"""
    s = await Setup.make(boot, ready=False)
    assert (await s.view())['device'] == {'name': PHONE, 'connected': True, 'ready': False, 'haptics': True}

    refused = await s.start()
    assert refused.status == 409
    assert refused.body['error'] == 'device_not_ready'
    assert haptic_of(await s.view())['attemptsLeft'] == 3

    # omul atinge "Pregateste vibratiile" pe telefon
    await s.device.socket.call('device:ready', {})
    assert (await s.view())['device']['ready'] is True
    assert (await s.start()).status == 200


async def test_cifrele_ajung_doar_la_dispozitiv(boot):
    """haptic: cifrele ajung doar la dispozitiv, una câte una; corecte după vibrație → „human”"""
    s = await Setup.make(boot)
    page = s.app.socket({'role': 'page', 'sessionId': s.id})
    page_messages = page.inbox('probe')
    await page.connect()

    started = await s.start()
    assert started.status == 200
    assert started.body['challenge'] == {'length': CODE_LENGTH, 'maxDigit': MAX_DIGIT, 'step': 1, 'windowMs': WINDOW_MS}

    for step in range(1, CODE_LENGTH + 1):
        played = await s.device.messages.next()
        assert played['probe'] == 'haptic'
        assert played['type'] == 'play'
        assert played['payload'] == {
            'step': step,
            'of': CODE_LENGTH,
            'pattern': played['payload']['pattern'],
            'windowMs': WINDOW_MS,
        }
        digit = pulses(played['payload']['pattern'])
        assert 1 <= digit <= MAX_DIGIT
        assert s.device.messages.count() == 0  # o singura cifra pe rand

        s.clock.time += play_ms(digit) + 400
        reply = await s.submit({'digit': digit})
        assert reply.status == 200
        if step < CODE_LENGTH:
            assert reply.body == next_step(step + 1, started)
        else:
            assert reply.body['done'] is True
            assert reply.body['result']['verdict'] == 'human'
            assert reply.body['result']['score'] == 1
            assert reply.body['result']['details']['correct'] == CODE_LENGTH
    assert (await s.device.messages.next())['type'] == 'end'

    # pagina nu a primit nimic prin socket
    await wait(50)
    assert page_messages.count() == 0
    assert (await s.view())['verdict'] == 'human'

    # proba incheiata nu mai primeste raspunsuri
    assert (await s.submit({'digit': 1})).status == 409

    lines = (s.app.data_dir / 'results.jsonl').read_text(encoding='utf-8').strip().split('\n')
    log = [json.loads(line) for line in lines]
    assert len(log) == 1
    assert log[0]['probe'] == 'haptic'
    assert log[0]['verdict'] == 'human'


async def test_cifra_gresita_nu_se_vede_pe_loc(boot):
    """haptic: o cifră greșită nu se vede pe loc; la final „unclear”, cu câte cifre au fost corecte"""
    s = await Setup.make(boot)
    started = await s.start()
    for step in range(1, CODE_LENGTH + 1):
        digit = pulses((await s.device.messages.next())['payload']['pattern'])
        # a doua cifra: ghicita imediat, si gresit (o ghicitoare gresita nu inseamna "bot")
        if step != 2:
            s.clock.time += play_ms(digit) + 400
        reply = await s.submit({'digit': digit % MAX_DIGIT + 1 if step == 2 else digit})
        if step < CODE_LENGTH:
            assert reply.body == next_step(step + 1, started)  # la fel ca la o cifra corecta
            continue
        result = reply.body['result']
        assert result['verdict'] == 'unclear'
        assert result['score'] == 0.75
        assert result['details']['correct'] == 3
        assert result['details']['note'] == '3 din 4 cifre corecte.'
        assert 'code' not in result['details']


async def test_cifra_corecta_prea_devreme(boot):
    """haptic: o cifră corectă sosită înainte să se termine vibrația ei → „bot”"""
    s = await Setup.make(boot)
    await s.start()
    for step in range(1, CODE_LENGTH + 1):
        digit = pulses((await s.device.messages.next())['payload']['pattern'])
        # prima cifra: corecta, dar imediat, ca de la un program care citeste tiparul
        if step > 1:
            s.clock.time += play_ms(digit) + 400
        reply = await s.submit({'digit': digit})
        if step < CODE_LENGTH:
            assert reply.body['done'] is False  # nici acum nu afla nimic pe loc
            continue
        assert reply.body['result']['verdict'] == 'bot'
        assert reply.body['result']['score'] == 0
        assert reply.body['result']['details']['correct'] == CODE_LENGTH
        assert reply.body['result']['details']['times'][0] == 0


async def test_dupa_fereastra_unei_cifre(boot):
    """haptic: după fereastra unei cifre, proba se încheie „unclear”"""
    s = await Setup.make(boot)
    await s.start()
    await s.device.messages.next()
    s.clock.time += WINDOW_MS + 1
    late = await s.submit({'digit': 1})
    assert late.status == 200
    assert late.body['done'] is True
    assert late.body['result']['verdict'] == 'unclear'
    assert late.body['result']['details']['reason'] == 'timeout'
    assert (await s.device.messages.next())['type'] == 'end'


async def test_raspuns_gresit_ca_forma(boot):
    """haptic: răspuns greșit ca formă → 400, iar proba rămâne la aceeași cifră"""
    s = await Setup.make(boot)
    await s.start()
    digit = pulses((await s.device.messages.next())['payload']['pattern'])
    bodies = [{}, {'digit': 0}, {'digit': MAX_DIGIT + 1}, {'digit': 2.5}, {'digit': '3'}, {'digit': True},
              {'digits': [1, 2, 3, 4]}, [1]]
    for body in bodies:
        refused = await s.submit(body)
        assert refused.status == 400, body
        assert refused.body['error'] == 'bad_payload'
    s.clock.time += play_ms(digit) + 400
    accepted = await s.submit({'digit': digit})
    assert accepted.body['challenge']['step'] == 2
    assert (await s.device.messages.next())['payload']['step'] == 2


async def test_trei_rezultate_neconcludente(boot):
    """haptic: trei greseli, separat de o proba abandonata; a treia inseamna „bot”"""
    s = await Setup.make(boot)
    abandoned = await s.start()
    assert abandoned.body['attemptsLeft'] == 2
    await s.device.messages.next()
    s.clock.time += WINDOW_MS + 1

    for remaining in (2, 1, 0):
        started = await s.start()
        assert started.status == 200
        assert started.body['attemptsLeft'] == 1
        assert started.body['inconclusiveAttemptsLeft'] == remaining + 1
        await s.device.messages.next()
        s.clock.time += WINDOW_MS + 1
        reply = await s.submit({'digit': 1})
        assert reply.body['result']['details']['reason'] == 'timeout'
        assert reply.body['result']['verdict'] == ('unclear' if remaining else 'bot')
        assert reply.body['attemptsLeft'] == 2
        assert reply.body['inconclusiveAttemptsLeft'] == remaining
        assert (await s.device.messages.next())['type'] == 'end'
    refused = await s.start()
    assert refused.status == 403
    assert refused.body['error'] == 'access_denied'
    assert (await s.view())['verdict'] == 'bot'
    assert s.device.messages.count() == 0


async def test_dispozitivul_pleaca_in_mijlocul_probei(boot):
    """haptic: dispozitivul pleacă în mijlocul probei → „unclear”"""
    s = await Setup.make(boot)
    await s.start()
    digit = pulses((await s.device.messages.next())['payload']['pattern'])
    await s.device.socket.close()
    await wait(50)
    s.clock.time += play_ms(digit) + 400
    reply = await s.submit({'digit': digit})
    assert reply.body['done'] is True
    assert reply.body['result']['verdict'] == 'unclear'
    assert reply.body['result']['details']['reason'] == 'device_lost'


async def test_pregatirea_se_pierde_la_reconectare(boot):
    """pregătirea se pierde la reconectare, iar pagina află când revine"""
    app = await boot()
    sid = (await app.session())['id']
    page = app.socket({'role': 'page', 'sessionId': sid})
    updates = page.inbox('session:update')
    await page.connect()

    device = await app.device()
    await app.api('POST', f'/sessions/{sid}/device', {'code': device.code})
    assert (await app.api('GET', f'/sessions/{sid}')).body['device']['ready'] is True

    await device.socket.close()
    await wait(50)
    assert (await app.api('GET', f'/sessions/{sid}')).body['device'] == {
        'name': PHONE,
        'connected': False,
        'ready': False,
        'haptics': True,
    }

    back = await app.device(ready=False, keys=device.keys)
    assert (await app.api('GET', f'/sessions/{sid}')).body['device']['ready'] is False
    while updates.count() > 0:
        await updates.next()  # golim semnalele de pana acum
    await back.socket.call('device:ready', {})
    await updates.next()
    assert (await app.api('GET', f'/sessions/{sid}')).body['device']['ready'] is True
