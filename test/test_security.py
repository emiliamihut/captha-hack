"""Atacurile unui program care vrea verdictul "human" fara un om care simte vibratiile.
Fiecare test joaca un atac si verifica faptul ca nu mai trece."""

import asyncio
import json
import math
import os
import re
import sys

import pytest

from device_channel import Channel, generate_device_key, public_key_of
from harness import Clock, Refused, haptic_of, pass_haptic, pulses
from server.channel import Handshake, from_base64url, parse_public_key
from server.shared import CODE_LENGTH, FRAME_BYTES, VERSION, WINDOW_MS, play_ms

PHONE = 'Telefon de test'
FRAME_TEXT_LENGTH = math.ceil((FRAME_BYTES + 16) * 4 / 3)


async def knock(app, auth, reply=lambda challenge: {}) -> str:
    """Un intrus bate la usa canalului de dispozitive. `reply(challenge)` e raspunsul lui la salut.

    Intoarce codul refuzului sau "admitted" daca serverul l-a primit ca dispozitiv.
    """
    full = {'role': 'device', 'v': VERSION, 'name': 'intrus', **auth}
    socket = app.socket({key: value for key, value in full.items() if value is not None})
    outcome = asyncio.get_running_loop().create_future()

    def settle(value):
        if not outcome.done():
            outcome.set_result(value)

    socket.on('device:refused', lambda data: settle(data['error']))
    socket.on('device:state', lambda frame: settle('admitted'))
    socket.answer('device:challenge', reply)
    try:
        await socket.connect()
    except Refused as refusal:
        return str(refusal)
    return await asyncio.wait_for(outcome, 5)


async def setup(boot, **overrides):
    """Serviciul cu ceas fals, o sesiune si un dispozitiv inscris, legat si pregatit."""
    clock = Clock()
    app = await boot(now=clock, **overrides)
    sid = (await app.session())['id']
    device = await app.device()
    assert (await app.api('POST', f'/sessions/{sid}/device', {'code': device.code})).status == 200
    return app, sid, device, clock


async def test_fara_cheia_de_inscriere(boot):
    """atac: un program fără cheia de înscriere nu devine dispozitiv, deci nu ajunge la cifre"""
    app = await boot()
    keys = generate_device_key()
    public_key = public_key_of(keys)

    def answer(enroll_key):
        return lambda challenge: Channel(keys, challenge, enroll_key).reply

    # atacul care trecea inainte: un token ales de program tinea loc de identitate
    assert await knock(app, {'v': None, 'token': 'a' * 48}) == 'bad_device_key'
    # cu o cheie proprie, dar fara cheia de inscriere a serverului
    assert await knock(app, {'publicKey': public_key}, answer(None)) == 'not_enrolled'
    assert await knock(app, {'publicKey': public_key}, answer('o-cheie-ghicita')) == 'bad_enroll_key'
    assert app.enrollment.count() == 0

    # fara dispozitiv proba nu porneste, deci nicio cifra nu pleaca nicaieri
    sid = (await app.session())['id']
    refused = await app.api('POST', f'/sessions/{sid}/probes/haptic/start')
    assert refused.body['error'] == 'device_required'

    # acelasi dispozitiv, cu cheia pe care o are doar cine tine serverul
    assert await knock(app, {'publicKey': public_key}, answer(app.config.device_key)) == 'admitted'
    assert app.enrollment.count() == 1


async def test_cheia_publica_nu_ajunge(boot):
    """atac: cheia publică a unui dispozitiv înscris nu ajunge fără cheia lui privată"""
    app, sid, device, _ = await setup(boot)
    public_key = public_key_of(device.keys)
    own = generate_device_key()

    # intrusul a vazut cheia publica pe retea si se da drept dispozitivul
    assert await knock(app, {'publicKey': public_key}, lambda challenge: {'proof': 'AAAA'}) == 'bad_proof'
    assert await knock(app, {'publicKey': public_key}, lambda challenge: None) == 'bad_proof'
    # dovada facuta cu alta cheie privata
    forged = lambda challenge: Channel(own, challenge, app.config.device_key).reply  # noqa: E731
    assert await knock(app, {'publicKey': public_key}, forged) == 'bad_proof'

    # o dovada adevarata, prinsa de pe fir si reluata: e legata de salutul ei
    other = await app.device()
    other_key = public_key_of(other.keys)
    recorded = {}

    def honest(challenge):
        recorded['reply'] = Channel(other.keys, challenge).reply
        return recorded['reply']

    assert await knock(app, {'publicKey': other_key}, honest) == 'admitted'
    assert await knock(app, {'publicKey': other_key}, lambda challenge: recorded['reply']) == 'bad_proof'

    # dispozitivul adevarat nu a fost dat afara si primeste in continuare proba
    assert (await app.api('GET', f'/sessions/{sid}')).body['device'] == {
        'name': PHONE,
        'connected': True,
        'ready': True,
        'haptics': True,
    }
    assert (await app.api('POST', f'/sessions/{sid}/probes/haptic/start')).status == 200
    assert (await device.messages.next())['type'] == 'play'


async def test_cine_asculta_reteaua(boot):
    """atac: cine ascultă rețeaua vede doar cadre criptate, la fel de lungi pentru orice cifră"""
    app, sid, device, clock = await setup(boot)
    stranger = await app.device()  # alt dispozitiv inscris, cu cheile lui
    digits = set()
    sizes = set()
    numbers = []
    wire = []  # octetii cadrelor, asa cum trec prin retea

    for round_number in range(12):
        if len(digits) >= 3:
            break
        if round_number > 0:
            sid = (await app.session({'previous': sid}))['id']
        reply = (await app.api('POST', f'/sessions/{sid}/probes/haptic/start')).body
        for _ in range(CODE_LENGTH + 1):
            frame = await device.frames.next()
            message = await device.messages.next()
            assert sorted(frame) == ['data', 'n']
            sizes.add(len(frame['data']))
            numbers.append(frame['n'])
            wire.append(from_base64url(frame['data']))
            with pytest.raises(Exception):
                stranger.open(frame)  # alta cheie: nu se deschide
            if message['type'] == 'end':
                break

            digit = pulses(message['payload']['pattern'])
            digits.add(digit)
            clock.time += play_ms(digit) + 400
            reply = (await app.api('POST', f'/sessions/{sid}/probes/haptic/submit', {'digit': digit})).body
        assert reply['result']['verdict'] == 'human'

    # si starea dispozitivului (cu codul de legare) vine tot ca un cadru criptat, la fel de lung
    state = await stranger.state_frames.next()
    assert sorted(state) == ['data', 'n']
    sizes.add(len(state['data']))
    wire.append(from_base64url(state['data']))

    assert len(digits) >= 3, 'au trecut cifre diferite'
    # cifra 1, cifra 5 si sfarsitul probei arata la fel: un singur bloc plus eticheta AES-GCM
    assert sizes == {FRAME_TEXT_LENGTH}
    # starile si mesajele probelor impart acelasi numar de cadru (o stare vine si la mutarea pe
    # alta sesiune): impreuna dau 1, 2, 3..., deci nicio pereche (cheie, iv) nu se repeta
    assert all(index == 0 or n > numbers[index - 1] for index, n in enumerate(numbers))
    every = list(numbers)
    while device.state_frames.count() > 0:
        sent = await device.state_frames.next()
        sizes.add(len(sent['data']))
        wire.append(from_base64url(sent['data']))
        every.append(sent['n'])
    assert sorted(every) == list(range(1, len(every) + 1))
    assert sizes == {FRAME_TEXT_LENGTH}
    seen = b''.join(wire)
    for leak in (b'pattern', b'haptic', b'windowMs', b'"paired"', b'"code"'):
        assert leak not in seen, leak


def test_cadrul_se_deschide_doar_ca_evenimentul_lui():
    """un cadru se deschide doar ca evenimentul pentru care a fost făcut"""
    keys = generate_device_key()
    server = Handshake(parse_public_key(public_key_of(keys)))
    device = Channel(keys, {**server.challenge, 'enrolled': True})
    state = {'paired': False, 'code': 'ABCD', 'name': 'Telefon'}
    play = {'probe': 'haptic', 'type': 'play', 'payload': {'pattern': [0, 1500, 130]}}

    # o stare prezentata ca mesaj de proba nu se deschide; ca stare, da
    sealed_state = server.seal('device:state', state)
    with pytest.raises(Exception):
        device.open('probe', sealed_state)
    assert device.open('device:state', sealed_state) == state

    # si invers: un mesaj de proba nu poate fi citit ca stare (adica drept ceva ce se afiseaza)
    sealed_play = server.seal('probe', play)
    with pytest.raises(Exception):
        device.open('device:state', sealed_play)
    with pytest.raises(Exception):
        device.open('altceva', sealed_play)
    assert device.open('probe', sealed_play) == play


async def test_cadru_reluat_sau_modificat(boot):
    """atac: un cadru reluat sau modificat e aruncat de dispozitiv"""
    app, sid, device, clock = await setup(boot)
    await app.api('POST', f'/sessions/{sid}/probes/haptic/start')
    frame = await device.frames.next()
    first = await device.messages.next()
    assert first['type'] == 'play'

    with pytest.raises(Exception):
        device.open(frame)  # acelasi cadru, a doua oara
    flipped = ('B' if frame['data'][0] == 'A' else 'A') + frame['data'][1:]
    with pytest.raises(Exception):
        device.open({'n': frame['n'] + 1, 'data': flipped})
    with pytest.raises(Exception):
        device.open({'n': frame['n'] + 1, 'data': frame['data']})  # acelasi continut, alt numar
    with pytest.raises(Exception):
        device.open({'n': 'x', 'data': frame['data']})

    # canalul merge mai departe pentru cadrele adevarate
    digit = pulses(first['payload']['pattern'])
    clock.time += play_ms(digit) + 400
    await app.api('POST', f'/sessions/{sid}/probes/haptic/submit', {'digit': digit})
    assert (await device.messages.next())['payload']['step'] == 2


async def test_inscrierea_tine_dupa_repornire(boot):
    """înscrierea ține după repornire; un dispozitiv șters din listă e refuzat"""
    first = await boot()
    device = await first.device()
    list_file = first.data_dir / 'devices.json'
    saved = json.loads(list_file.read_text(encoding='utf-8'))
    assert len(saved) == 1
    assert sorted(saved[0]) == ['enrolledAt', 'id', 'name', 'publicKey']
    assert saved[0]['publicKey'] == public_key_of(device.keys)
    assert re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z', saved[0]['enrolledAt'])
    if sys.platform != 'win32':
        for file in (list_file, first.data_dir / 'device-key'):
            assert os.stat(file).st_mode & 0o777 == 0o600, file

    # alt proces de server pe aceleasi date: aceeasi cheie de inscriere, aceleasi dispozitive
    second = await boot(data_dir=first.data_dir)
    assert second.config.device_key == first.config.device_key
    back = await second.device(keys=device.keys, enroll_key=None)
    assert re.fullmatch(r'[A-Z2-9]{4}', back.code)

    # scos din lista: refuzat la urmatoarea conectare, fara repornirea serverului
    list_file.write_text('[]', encoding='utf-8')
    with pytest.raises(Refused, match='not_enrolled'):
        await second.device(keys=device.keys, enroll_key=None)


async def test_ghicitul_e_franat_pe_dispozitiv(boot):
    """atac: ghicitul e frânat pe dispozitiv, oricâte sesiuni noi ar porni programul"""
    app, sid, device, clock = await setup(boot, device_free_runs=2)

    def start(session_id):
        return app.api('POST', f'/sessions/{session_id}/probes/haptic/start')

    async def lose(session_id):
        """O proba pornita si pierduta: programul nu simte nimic si lasa timpul sa treaca."""
        assert (await start(session_id)).status == 200
        await device.messages.next()
        clock.time += WINDOW_MS + 1
        await app.api('POST', f'/sessions/{session_id}/probes/haptic/submit', {'digit': 1})
        assert (await device.messages.next())['type'] == 'end'

    await lose(sid)
    await lose(sid)
    blocked = await start(sid)
    assert blocked.status == 429
    assert blocked.body['error'] == 'device_cooldown'
    # pauza nu costa o incercare, iar o sesiune noua nu o sterge
    limits = haptic_of((await app.api('GET', f'/sessions/{sid}')).body)
    assert limits['attemptsLeft'] == 3
    assert limits['inconclusiveAttemptsLeft'] == 1
    following = await app.session({'previous': sid})
    assert (await start(following['id'])).body['error'] == 'device_cooldown'

    # dupa pauza merge o proba; daca e pierduta si ea, pauza urmatoare e dubla
    clock.time += 30_000
    await lose(following['id'])
    clock.time += 30_000
    assert (await start(following['id'])).body['error'] == 'device_cooldown'
    clock.time += 30_000

    # un om care trece proba sterge numaratoarea
    assert (await pass_haptic(app, following['id'], device, clock))['result']['verdict'] == 'human'
    fresh = await app.session({'previous': following['id']})
    assert (await start(fresh['id'])).status == 200


async def test_codul_de_legare_nu_poate_fi_ghicit(boot):
    """atac: codul de legare nu poate fi ghicit din multe sesiuni"""
    app = await boot(pairs_per_minute=3)
    device = await app.device()
    for code in ('AAAA', 'BBBB', 'CCCC'):
        sid = (await app.session())['id']
        assert (await app.api('POST', f'/sessions/{sid}/device', {'code': code})).status == 404
    # a patra incercare de pe aceeasi adresa e oprita, chiar cu codul bun si o sesiune noua
    sid = (await app.session())['id']
    refused = await app.api('POST', f'/sessions/{sid}/device', {'code': device.code})
    assert refused.status == 429
    assert refused.body['error'] == 'too_many_pair_tries'


async def test_socketul_merge_prin_orice_tunel_si_nu_da_nimic_altor_site_uri(boot):
    """socket: merge prin tunel sau proxy, orice nume de gazdă ar vedea serverul; alt site nu poate citi nimic"""
    app = await boot()
    sid = (await app.session())['id']
    port = app.url.rsplit(':', 1)[1]
    route = '/socket.io/?EIO=4&transport=polling'

    # primul pas al conexiunii, cum il face browserul unei pagini de la `Origin`
    senders = [
        {},  # helperul si aplicatia nu trimit Origin
        {'Origin': app.url},
        {'Origin': f'http://localhost:{port}', 'Host': f'localhost:{port}'},
        # tunel https care pastreaza numele public
        {'Origin': 'https://exemplu.trycloudflare.com', 'Host': 'exemplu.trycloudflare.com', 'X-Forwarded-Proto': 'https'},
        # proxy care pune numele local in locul celui public
        {'Origin': 'https://exemplu.example', 'Host': f'127.0.0.1:{port}'},
    ]
    for headers in senders:
        assert (await app.get(route, headers=headers)).status == 200, headers

    # alt site deschis in acelasi browser: raspunsul nu are antetele cu care l-ar putea citi,
    # iar fara id-ul unei sesiuni sau cheia unui dispozitiv serverul nu ii da nimic
    foreign = await app.get(route, headers={'Origin': 'https://alt-site.example'})
    assert 'Access-Control-Allow-Origin' not in foreign.headers
    assert 'Access-Control-Allow-Credentials' not in foreign.headers
    blind = await app.get('/api/sessions/' + sid, headers={'Origin': 'https://alt-site.example'})
    assert 'Access-Control-Allow-Origin' not in blind.headers
    stranger = app.socket({'role': 'page', 'sessionId': 'ghicit'})
    with pytest.raises(Refused) as refusal:
        await stranger.connect()
    assert str(refusal.value) == 'session_not_found'
