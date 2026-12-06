"""Helperul de trackpad adevarat, cap-coada, cu playerul compilat pentru teste (-D DRYRUN):
face toata criptografia, dar scrie tiparul pe stderr in loc sa miste trackpadul."""

import asyncio
import json
import os
import re
from pathlib import Path

import pytest
import socketio
from aiohttp import web

from harness import Clock, pulses, wait
from server.channel import Handshake, parse_public_key
from server.shared import CODE_LENGTH, digit_pattern, play_ms
from trackpad_tools import (BUILD_MS, DRY_PLAYER, HELPER_APP, NODE, ROOT, SKIP_HELPER, SKIP_SWIFT, ask_helper,
                            build_dry_player, folder, free_port)

HELPER = ROOT / 'helpers' / 'trackpad' / 'trackpad.js'
needs_helper = pytest.mark.skipif(bool(SKIP_HELPER), reason=SKIP_HELPER or '')
needs_swift = pytest.mark.skipif(bool(SKIP_SWIFT), reason=SKIP_SWIFT or '')
# un tipar de vibratii scris in clar: [..], 1500 (pauza de inceput) sau 130 (un puls)
PATTERN = r'\[|\b1500\b|\b130\b'


async def start_helper(spawn, url: str, **env):
    """Porneste helperul adevarat catre `url`. `env` se adauga peste un mediu fara chei."""
    # TRACKPAD_PORT 0: legarea din pagina asculta pe un port liber, nu pe cel al helperului adevarat
    clean = {**os.environ, 'TRACKPAD_DRYRUN': '1', 'TRACKPAD_PORT': '0'}
    clean.pop('DEVICE_KEY', None)
    clean.pop('VERIFY_URL', None)
    return await spawn([NODE, HELPER, url], {**clean, **env})


def play(digit: int, step: int = 1) -> dict:
    return {'probe': 'haptic', 'type': 'play', 'payload': {'step': step, 'of': CODE_LENGTH, 'pattern': digit_pattern(digit), 'windowMs': 1}}


@needs_helper
async def test_helperul_se_inscrie_si_omul_trece_proba(boot, spawn, tmp_path):
    """trackpad: helperul se înscrie, primește cifrele criptate și omul trece proba"""
    clock = Clock()
    app = await boot(now=clock)
    state = folder(tmp_path, 'state')
    env = {'TRACKPAD_STATE': state, 'DATA_DIR': folder(tmp_path, 'data')}

    first = await start_helper(spawn, app.url, **env, DEVICE_KEY=app.config.device_key)
    code = (await first.out.find(r'tastează codul (\w{4}) ', BUILD_MS)).group(1)
    assert app.enrollment.count() == 1

    sid = (await app.session())['id']
    assert (await app.api('POST', f'/sessions/{sid}/device', {'code': code})).status == 200
    await first.out.find(r'Legat de o sesiune')
    for tries in range(101):
        if (await app.api('GET', f'/sessions/{sid}')).body['device']['ready']:
            break
        assert tries < 100, 'helperul nu a ajuns pregătit'
        await wait(20)

    reply = (await app.api('POST', f'/sessions/{sid}/probes/haptic/start')).body
    for step in range(1, CODE_LENGTH + 1):
        # ce ar fi redat trackpadul; doar playerul a putut deschide cadrul
        played = json.loads((await first.err.find(r'^dryrun (\[.*\])$')).group(1))
        digit = pulses(played)
        assert played == digit_pattern(digit)
        await first.out.find(f'^Cifra {step} din {CODE_LENGTH}: simte')
        clock.time += play_ms(digit) + 400
        reply = (await app.api('POST', f'/sessions/{sid}/probes/haptic/submit', {'digit': digit})).body
    assert reply['result']['verdict'] == 'human'
    await first.out.find(r'Proba s-a încheiat')

    # helperul (Node) nu a vazut si nu a scris niciun tipar: in terminal apare doar pasul
    assert not any(re.search(PATTERN, line) for line in first.out.seen), '\n'.join(first.out.seen)

    # cheia privata sta in fisierul playerului, nu la server
    saved = json.loads((Path(state) / 'trackpad-key.json').read_text(encoding='utf-8'))
    assert saved['store'] == 'file'  # playerul de test nu foloseste Secure Enclave
    enrolled = json.loads((app.data_dir / 'devices.json').read_text(encoding='utf-8'))
    assert enrolled[0]['name'] == 'Trackpad MacBook'
    assert saved['key'] not in json.dumps(enrolled)

    # repornit fara cheia de inscriere: e deja inscris si revine in aceeasi sesiune
    first.process.terminate()
    await first.exited()
    again = await start_helper(spawn, app.url, **env)
    await again.out.find(r'Legat de o sesiune', 20_000)
    assert app.enrollment.count() == 1


@needs_helper
async def test_pagina_serverului_leaga_helperul_fara_cod(boot, spawn, tmp_path):
    """trackpad: pagina serverului leagă helperul de pe același Mac fără cod; alte pagini nu pot"""
    app = await boot()
    port = free_port()
    run = await start_helper(spawn, app.url, TRACKPAD_STATE=folder(tmp_path, 'state'), DATA_DIR=folder(tmp_path, 'data'),
                             DEVICE_KEY=app.config.device_key, TRACKPAD_PORT=str(port))
    await run.out.find(r'alege „Pe acest laptop”', BUILD_MS)

    page = app.url  # de unde vine pagina de verificare
    sid = (await app.session())['id']

    async def pair_link():
        return (await app.api('POST', f'/sessions/{sid}/pair-link')).body['token']

    async def device():
        return (await app.api('GET', f'/sessions/{sid}')).body['device']

    # pagina serverului afla ca helperul e pornit; merge si cu celalalt nume al serverului local
    seen = await ask_helper(port, 'GET', '/', origin=page)
    assert seen.status == 200
    assert seen.body == {'app': HELPER_APP, 'connected': True, 'paired': False}
    assert seen.headers.get('Access-Control-Allow-Origin') == page
    assert (await ask_helper(port, 'GET', '/', origin=page.replace('127.0.0.1', 'localhost'))).status == 200
    preflight = await ask_helper(port, 'OPTIONS', '/pair', origin=page)
    assert preflight.status == 204
    assert re.search('content-type', preflight.headers['Access-Control-Allow-Headers'], re.IGNORECASE)

    # alt site deschis in acelasi browser, o cerere fara origine, un nume strain indreptat spre
    # acest Mac: niciuna nu primeste raspuns si nu leaga nimic, nici cu un token bun
    token = await pair_link()
    strangers = [
        {'origin': 'https://alt-site.example'},
        {'origin': f'http://127.0.0.1:{port}'},
        {},
        {'origin': page, 'host': f'alt-site.example:{port}'},
    ]
    for sender in strangers:
        for method, route, body in (('GET', '/', None), ('OPTIONS', '/pair', None), ('POST', '/pair', {'token': token})):
            extra = {} if body is None else {'body': body}
            refused = await ask_helper(port, method, route, **sender, **extra)
            assert refused.status == 403, (sender, method)
            assert refused.headers.get('Access-Control-Allow-Origin') is None
            assert refused.body is None
    assert await device() is None

    # serverul decide: un token inventat sau lipsa nu leaga nimic
    invented = await ask_helper(port, 'POST', '/pair', origin=page, body={'token': 'nu-exista'})
    assert (invented.status, invented.body) == (409, {'ok': False, 'error': 'pair_link_expired'})
    assert (await ask_helper(port, 'POST', '/pair', origin=page, body={})).status == 400
    assert (await ask_helper(port, 'GET', '/altceva', origin=page)).status == 404
    assert await device() is None

    # tokenul sesiunii, trimis de pagina serverului: trackpadul e legat, fara niciun cod
    paired = await ask_helper(port, 'POST', '/pair', origin=page, body={'token': token})
    assert (paired.status, paired.body) == (200, {'ok': True})
    assert (await device())['name'] == 'Trackpad MacBook'
    await run.out.find(r'Legat de o sesiune')
    assert (await ask_helper(port, 'GET', '/', origin=page)).body['paired'] is True

    # tokenul merge o singura data, si doar pentru sesiunea lui
    again = await ask_helper(port, 'POST', '/pair', origin=page, body={'token': token})
    assert (again.status, again.body) == (409, {'ok': False, 'error': 'pair_link_expired'})

    # pe aici nu trece nicio cifra: o proba pornita acum ajunge tot doar la player
    assert (await app.api('POST', f'/sessions/{sid}/probes/haptic/start')).status == 200
    await run.err.find(r'^dryrun ')
    assert not any(re.search(PATTERN, line) for line in run.out.seen), '\n'.join(run.out.seen)


@needs_helper
async def test_fara_cheia_de_inscriere_helperul_e_refuzat(boot, spawn, tmp_path):
    """trackpad: fără cheia de înscriere sau cu una greșită, helperul e refuzat"""
    app = await boot()
    env = {'TRACKPAD_STATE': folder(tmp_path, 'state'), 'DATA_DIR': folder(tmp_path, 'data')}

    unknown = await start_helper(spawn, app.url, **env)
    await unknown.err.find(r'nu cunoaște încă trackpadul', BUILD_MS)
    assert await unknown.exited() == 1

    wrong = await start_helper(spawn, app.url, **env, DEVICE_KEY='o-cheie-care-nu-e-a-serverului')
    await wrong.err.find(r'Cheia de înscriere e greșită', 20_000)
    assert await wrong.exited() == 1
    assert app.enrollment.count() == 0


@needs_helper
async def test_doua_saluturi_suprapuse(spawn, tmp_path):
    """trackpad: două saluturi suprapuse: helperul răspunde doar la ultimul, cu dovada lui"""
    # un server care saluta de doua ori la rand, ca la o reconectare dubla in timpul unei cifre
    sio = socketio.AsyncServer(async_mode='aiohttp')
    site = web.Application()
    sio.attach(site)
    runner = web.AppRunner(site, access_log=None, shutdown_timeout=1)
    await runner.setup()
    await web.TCPSite(runner, '127.0.0.1', 0).start()
    loop = asyncio.get_running_loop()
    greeted = loop.create_future()

    @sio.event
    async def connect(sid, environ, auth):
        key = parse_public_key(auth['publicKey'])
        first, second = Handshake(key), Handshake(key)
        acks = []

        def on_second(reply=None):
            acks.append(('second', reply))
            # timp si pentru un raspuns ratacit
            loop.call_later(0.2, lambda: greeted.done() or greeted.set_result((sid, acks, first, second)))

        async def greet():
            await sio.emit('device:challenge', {**first.challenge, 'enrolled': True}, to=sid,
                           callback=lambda reply=None: acks.append(('first', reply)))
            await sio.emit('device:challenge', {**second.challenge, 'enrolled': True}, to=sid, callback=on_second)

        sio.start_background_task(greet)

    run = None
    try:
        run = await start_helper(spawn, f'http://127.0.0.1:{runner.addresses[0][1]}',
                                 TRACKPAD_STATE=folder(tmp_path, 'state'), DATA_DIR=folder(tmp_path, 'data'))
        sid, acks, first, second = await asyncio.wait_for(greeted, BUILD_MS / 1000)
        assert [name for name, reply in acks] == ['second']
        assert second.proves(acks[0][1]) is True
        assert first.proves(acks[0][1]) is False

        # playerul tine cheile celui de-al doilea salut: cadrele lui se deschid
        await sio.emit('probe', second.seal('probe', play(3)), to=sid)
        await run.err.find(r'^dryrun ')
    finally:
        if run is not None:
            run.process.kill()
        await runner.cleanup()


@needs_swift
async def test_playerul_deschide_doar_cadrele_serverului(spawn, tmp_path):
    """trackpad: playerul deschide doar cadrele serverului, o singură dată, și nu spune ce a redat"""
    await build_dry_player()
    run = await spawn([DRY_PLAYER, tmp_path / 'key.json'], dict(os.environ), stdin=True)
    out, err, tell = run.out, run.err, run.tell

    async def said(field: str) -> dict:
        """Urmatoarea linie JSON a playerului care are campul dat."""
        return json.loads((await out.find(f'"{field}"')).string)

    ready = await said('ready')
    key = parse_public_key(ready['publicKey'])
    assert key is not None, 'cheia publică e un punct P-256'

    def frame(handshake, event, message, sent_as=None) -> dict:
        """Un cadru de la `handshake`, dat playerului ca evenimentul `sent_as` (implicit cel adevarat)."""
        return {'op': 'frame', 'event': sent_as or event, **handshake.seal(event, message)}

    # un cadru inainte de salut nu are cu ce fi deschis
    early = Handshake(key)
    tell(frame(early, 'probe', play(3)))
    await err.find(r'cadru ignorat')

    # salutul serverului: playerul dovedeste ca are cheia privata
    server = Handshake(key)
    tell({'op': 'hello', 'nonce': server.challenge['nonce'], 'key': server.challenge['key']})
    assert server.proves(await said('proof')) is True

    # starea vine tot criptata; helperul primeste din ea doar daca e legat si codul de legare
    tell(frame(server, 'device:state', {'paired': False, 'code': 'AB2D', 'name': 'Trackpad MacBook'}))
    assert await said('state') == {'state': {'paired': False, 'code': 'AB2D'}}
    tell(frame(server, 'device:state', {'paired': True, 'code': None, 'name': 'x'}))
    assert await said('state') == {'state': {'paired': True}}
    # un "cod" care nu arata a cod nu trece spre helper
    tell(frame(server, 'device:state', {'paired': False, 'code': '[0,1500,130]'}))
    assert await said('state') == {'state': {'paired': False}}

    played = frame(server, 'probe', play(4, 2))
    tell(played)
    assert json.loads((await err.find(r'^dryrun (.*)$')).group(1)) == digit_pattern(4)
    # catre helper pleaca doar pasul
    assert await said('event') == {'event': 'play', 'step': 2, 'of': CODE_LENGTH}

    # reluat, modificat, facut pentru alt salut, tipar prea lung: toate aruncate
    tell(played)
    await err.find(r'cadru ignorat')
    following = frame(server, 'probe', play(2))
    tell({**following, 'data': ('B' if following['data'][0] == 'A' else 'A') + following['data'][1:]})
    await err.find(r'cadru ignorat')
    tell(frame(early, 'probe', play(5)))
    await err.find(r'cadru ignorat')
    tell(frame(server, 'probe', {'probe': 'haptic', 'type': 'play', 'payload': {'pattern': [30_000]}}))
    await err.find(r'tipar ignorat')
    # un mesaj de proba dat drept stare (ca sa fie scris pentru helper) nu se deschide; nici invers
    tell(frame(server, 'probe', play(5), 'device:state'))
    await err.find(r'cadru ignorat')
    tell(frame(server, 'device:state', {'paired': False, 'code': 'ZZZZ'}, 'probe'))
    await err.find(r'cadru ignorat')
    tell({**frame(server, 'probe', play(1)), 'event': 'altceva'})
    await err.find(r'cadru ignorat')
    tell({'op': 'hello', 'nonce': 'scurt', 'key': server.challenge['key']})
    assert await said('error') == {'error': 'bad_challenge'}

    # un salut nou merge, iar dupa el cadrele vechi nu mai sunt bune
    fresh = Handshake(key)
    tell({'op': 'hello', 'nonce': fresh.challenge['nonce'], 'key': fresh.challenge['key']})
    assert fresh.proves(await said('proof')) is True
    tell(frame(server, 'probe', play(1)))
    await err.find(r'cadru ignorat')
    tell(frame(fresh, 'probe', {'probe': 'haptic', 'type': 'end', 'payload': {}}))
    assert await said('event') == {'event': 'end'}

    # nimic din ce a scris playerul pentru helper nu contine un tipar
    assert not any('pattern' in line or '1500' in line or 'ZZZZ' in line for line in out.seen)
    assert len([line for line in err.seen if line.startswith('dryrun')]) == 1
