"""Aplicatia helper (helpers/trackpad/app), cap-coada, fara ferestre: raspunsurile omului vin
din mediu, iar playerul e cel de test (-D DRYRUN), care scrie tiparul pe stderr.
Doar binarul de test (-D TESTHOOKS) asculta de mediu; aplicatia impachetata intreaba omul.
Descarcarea aplicatiei de pe server e verificata in test_server.py."""

import asyncio
import json
import os
import re
from pathlib import Path

import pytest

from harness import Clock, pulses, wait
from server.shared import CODE_LENGTH, digit_pattern, play_ms
from trackpad_tools import CACHE, DRY_PLAYER, HELPER_APP, ROOT, SKIP_SWIFT, ask_helper, build_dry_player, build_swift, folder, free_port

APP_DIR = ROOT / 'helpers' / 'trackpad' / 'app'
APP_BINARY = CACHE / 'trackpad-app-test'
pytestmark = pytest.mark.skipif(bool(SKIP_SWIFT), reason=SKIP_SWIFT or '')
# un tipar de vibratii scris in clar: [..], 1500 (pauza de inceput) sau 130 (un puls)
PATTERN = r'\[|\b1500\b|\b130\b'


async def build() -> None:
    await build_dry_player()
    sources = sorted(APP_DIR.glob('*.swift'))
    await asyncio.to_thread(build_swift, APP_BINARY, sources, ['-D', 'TESTHOOKS'])


async def start_app(spawn, **env):
    """Porneste aplicatia fara ferestre. `env`: ESTIUMAN_APPROVE, DEVICE_KEY, TRACKPAD_STATE."""
    port = free_port()
    clean = {**os.environ, 'ESTIUMAN_HEADLESS': '1', 'ESTIUMAN_PLAYER': str(DRY_PLAYER), 'TRACKPAD_PORT': str(port)}
    clean.pop('DEVICE_KEY', None)
    clean.pop('ESTIUMAN_APPROVE', None)
    run = await spawn([APP_BINARY], {**clean, **env})
    run.port = port
    await run.out.find(r'Aștept pagina de verificare|Conectat la', 20_000)
    return run


async def test_pagina_careia_omul_ii_da_voie_leaga_trackpadul(boot, spawn, tmp_path):
    """aplicația helper: pagina căreia omul îi dă voie leagă trackpadul, iar proba ajunge la player"""
    await build()
    clock = Clock()
    app = await boot(now=clock)
    page = app.url
    state = folder(tmp_path, 'state')
    run = await start_app(spawn, TRACKPAD_STATE=state, ESTIUMAN_APPROVE=page, DEVICE_KEY=app.config.device_key)

    # unei pagini inca necunoscute i se spune doar ca helperul exista
    before = await ask_helper(run.port, 'GET', '/', origin=page)
    assert (before.status, before.body) == (200, {'app': HELPER_APP, 'known': False, 'connected': False, 'paired': False})
    assert before.headers.get('Access-Control-Allow-Origin') == page
    assert (await ask_helper(run.port, 'OPTIONS', '/pair', origin=page)).status == 204
    assert app.enrollment.count() == 0

    # omul da voie paginii: aplicatia se conecteaza la serverul ei, se inscrie si se leaga
    sid = (await app.session())['id']
    token = (await app.api('POST', f'/sessions/{sid}/pair-link')).body['token']
    paired = await ask_helper(run.port, 'POST', '/pair', origin=page, body={'token': token})
    assert (paired.status, paired.body) == (200, {'ok': True})
    assert app.enrollment.count() == 1
    await run.out.find(r'Legat de o sesiune')
    for tries in range(101):
        if ((await app.api('GET', f'/sessions/{sid}')).body['device'] or {}).get('ready'):
            break
        assert tries < 100, 'aplicația nu a ajuns pregătită'
        await wait(20)
    assert (await app.api('GET', f'/sessions/{sid}')).body['device']['name'] == 'Trackpad MacBook'
    after = await ask_helper(run.port, 'GET', '/', origin=page)
    assert after.body == {'app': HELPER_APP, 'known': True, 'connected': True, 'paired': True}
    # serverul local are doua nume, iar pagina poate fi deschisa cu oricare
    assert (await ask_helper(run.port, 'GET', '/', origin=page.replace('127.0.0.1', 'localhost'))).body['known'] is True

    # proba intreaga: cifrele ajung doar la player
    reply = (await app.api('POST', f'/sessions/{sid}/probes/haptic/start')).body
    for step in range(1, CODE_LENGTH + 1):
        played = json.loads((await run.err.find(r'^dryrun (\[.*\])$')).group(1))
        digit = pulses(played)
        assert played == digit_pattern(digit)
        await run.out.find(f'^Cifra {step} din {CODE_LENGTH}: simte')
        clock.time += play_ms(digit) + 400
        reply = (await app.api('POST', f'/sessions/{sid}/probes/haptic/submit', {'digit': digit})).body
    assert reply['result']['verdict'] == 'human'
    await run.out.find(r'Proba s-a încheiat')
    assert not any(re.search(PATTERN, line) for line in run.out.seen), '\n'.join(run.out.seen)

    # aplicatia tine minte serverul, nu si cheia de inscriere
    saved = (Path(state) / 'server.json').read_text(encoding='utf-8')
    assert json.loads(saved) == {'server': page}
    assert app.config.device_key not in saved

    # repornita fara nimic din mediu: revine singura la acelasi server, in aceeasi sesiune
    run.process.terminate()
    await run.exited()
    again = await start_app(spawn, TRACKPAD_STATE=state)
    await again.out.find(r'Legat de o sesiune', 20_000)
    assert app.enrollment.count() == 1
    assert (await ask_helper(again.port, 'GET', '/', origin=page)).body['paired'] is True

    # alta pagina, careia omul nu ii da voie: nu primeste trackpadul si nu schimba serverul
    other = await ask_helper(again.port, 'POST', '/pair', origin='https://alt-site.example', body={'token': 'orice'})
    assert (other.status, other.body) == (403, {'ok': False, 'error': 'denied'})
    assert (await ask_helper(again.port, 'GET', '/', origin='https://alt-site.example')).status == 403
    assert (await ask_helper(again.port, 'GET', '/', origin=page)).body['paired'] is True


async def test_fara_voia_omului_sau_fara_cheie_nu_se_leaga_nimic(boot, spawn, tmp_path):
    """aplicația helper: fără voia omului sau fără cheia de înscriere nu se leagă nimic"""
    await build()
    app = await boot()
    page = app.url
    sid = (await app.session())['id']

    async def pair_link():
        return (await app.api('POST', f'/sessions/{sid}/pair-link')).body['token']

    async def device():
        return (await app.api('GET', f'/sessions/{sid}')).body['device']

    # omul refuza pagina: aplicatia nu se conecteaza nicaieri si nu tine minte nimic
    state = folder(tmp_path, 'refuz')
    refusing = await start_app(spawn, TRACKPAD_STATE=state, DEVICE_KEY=app.config.device_key)
    denied = await ask_helper(refusing.port, 'POST', '/pair', origin=page, body={'token': await pair_link()})
    assert (denied.status, denied.body) == (403, {'ok': False, 'error': 'denied'})
    assert (await ask_helper(refusing.port, 'GET', '/', origin=page)).status == 403  # refuzata pana la repornire
    assert not (Path(state) / 'server.json').exists()

    # cereri care nu vin de la o pagina, sau nu sunt trimise chiar acestui Mac
    fresh = await start_app(spawn, TRACKPAD_STATE=folder(tmp_path, 'nou'), ESTIUMAN_APPROVE=page)
    for sender in ({}, {'origin': 'null'}, {'origin': f'{page}/cale'}, {'origin': page, 'host': f'alt-site.example:{fresh.port}'}):
        refused = await ask_helper(fresh.port, 'GET', '/', **sender)
        assert refused.status == 403, sender
        assert refused.headers.get('Access-Control-Allow-Origin') is None
    assert (await ask_helper(fresh.port, 'POST', '/pair', origin=page, body={})).status == 400
    assert (await ask_helper(fresh.port, 'GET', '/altceva', origin=page)).status == 404
    # o cerere prea mare e refuzata fara sa fie citita pana la capat
    big = await ask_helper(fresh.port, 'POST', '/pair', origin=page, body={'token': 'x' * 5000})
    assert big.status == 413

    # pagina are voie, dar omul nu are cheia de inscriere: serverul nu primeste Mac-ul
    keyless = await ask_helper(fresh.port, 'POST', '/pair', origin=page, body={'token': await pair_link()})
    assert (keyless.status, keyless.body) == (409, {'ok': False, 'error': 'not_enrolled'})

    # cu o cheie gresita, la fel
    wrong = await start_app(spawn, TRACKPAD_STATE=folder(tmp_path, 'gresit'), ESTIUMAN_APPROVE=page, DEVICE_KEY='x' * 32)
    bad_key = await ask_helper(wrong.port, 'POST', '/pair', origin=page, body={'token': await pair_link()})
    assert (bad_key.status, bad_key.body) == (409, {'ok': False, 'error': 'bad_enroll_key'})

    assert app.enrollment.count() == 0
    assert await device() is None
