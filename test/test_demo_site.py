import importlib.util
import json
import time
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import urlsplit

import aiohttp
import pytest

from harness import Clock, computed, pass_haptic

# folderul se numeste demo-site, deci nu se poate importa dupa nume
_spec = importlib.util.spec_from_file_location('demo_site_server', Path(__file__).resolve().parent.parent / 'demo-site' / 'server.py')
demo_site = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(demo_site)


@pytest.fixture
async def boot_site():
    """boot_site(**optiuni) porneste site-ul de test legat de un serviciu de verificare."""
    sites = []

    async def start(**options):
        site = demo_site.create_site(**options)
        sites.append(site)
        url = f"http://127.0.0.1:{await site.start(port=0, host='127.0.0.1')}"

        async def call(method, path, **request):
            async with aiohttp.ClientSession() as http:
                async with http.request(method, f'{url}{path}', **request) as response:
                    text = await response.text()
                    kind = response.headers.get('Content-Type', '')
                    return SimpleNamespace(status=response.status, text=text, headers=response.headers,
                                           body=json.loads(text) if kind.startswith('application/json') else None)

        return SimpleNamespace(
            url=url,
            post=lambda body: call('POST', '/api/messages', json=body),
            get=lambda path: call('GET', path),
            send=lambda **request: call('POST', '/api/messages', **request),
        )

    yield start
    for site in sites:
        await site.close()


async def human_token(app, clock) -> str:
    """O sesiune care a trecut proba haptica, deci are verdictul "human"."""
    sid = (await app.session())['id']
    device = await app.device()
    await app.api('POST', f'/sessions/{sid}/device', {'code': device.code})
    await pass_haptic(app, sid, device, clock)
    return (await app.api('POST', f'/sessions/{sid}/token')).body['token']


def now_clock() -> Clock:
    # proba haptica cere timp: il dam pe un ceas fals
    return Clock(int(time.time() * 1000))


async def test_publica_doar_cu_token_human(boot, boot_site):
    """site-ul publică doar cu un token „human”, o singură dată"""
    clock = now_clock()
    app = await boot(site_secret='secret-de-test', now=clock)
    site = await boot_site(verify_url=app.url, secret='secret-de-test')
    message = {'name': 'Ana', 'text': 'Salut din test.'}

    assert (await site.post({**message})).body['error'] == 'token_required'
    assert (await site.post({'name': '', 'text': '', 'token': 'x'})).body['error'] == 'bad_message'

    invented = await site.post({**message, 'token': 'inventat'})
    assert invented.status == 403
    assert invented.body['error'] == 'bad_token'

    token = await human_token(app, clock)
    published = await site.post({**message, 'token': token})
    assert published.status == 201
    assert published.body['messages'][0]['text'] == 'Salut din test.'

    replayed = await site.post({**message, 'token': token})
    assert replayed.status == 403
    assert replayed.body['reason'] == 'invalid_or_used_token'

    listed = (await site.get('/api/messages')).body
    assert len(listed['messages']) == 1
    assert listed['messages'][0]['name'] == 'Ana'


async def test_refuza_un_verdict_care_nu_e_human(boot, boot_site):
    """site-ul refuză un verdict care nu e „human”"""
    clock = now_clock()
    app = await boot(now=clock)
    site = await boot_site(verify_url=app.url, secret=app.config.site_secret)

    sid = (await app.session())['id']
    await app.api('POST', f'/sessions/{sid}/probes/ecou/start')
    clock.time += 5000  # cat i-a luat omului sa deseneze
    await app.api('POST', f'/sessions/{sid}/probes/ecou/submit', {'attempts': computed()})
    token = (await app.api('POST', f'/sessions/{sid}/token')).body['token']

    refused = await site.post({'name': 'Bot', 'text': 'Reclamă.', 'token': token})
    assert refused.status == 403
    assert refused.body['error'] == 'not_human'
    assert refused.body['verdict'] == 'bot'


async def test_secret_gresit_sau_serviciu_oprit(boot, boot_site):
    """site-ul nu publică dacă secretul lui e greșit sau serviciul nu răspunde"""
    clock = now_clock()
    app = await boot(site_secret='cel-bun', now=clock)
    token = await human_token(app, clock)

    wrong_secret = await boot_site(verify_url=app.url, secret='cel-gresit')
    refused = await wrong_secret.post({'name': 'Ana', 'text': 'Salut.', 'token': token})
    assert refused.status == 502
    assert refused.body['error'] == 'verify_refused'

    no_service = await boot_site(verify_url='http://127.0.0.1:9', secret='cel-bun')
    unreachable = await no_service.post({'name': 'Ana', 'text': 'Salut.', 'token': token})
    assert unreachable.status == 502
    assert unreachable.body['error'] == 'verify_unreachable'

    config = (await wrong_secret.get('/api/config')).body
    assert config['verifyUrl'] == f'http://127.0.0.1:{urlsplit(app.url).port}'
    # cu o adresa publica data, browserul e trimis acolo
    public = await boot_site(verify_url=app.url, verify_public_url='https://verificare.example')
    assert (await public.get('/api/config')).body['verifyUrl'] == 'https://verificare.example'


async def test_pagina_si_cererile_stricate(boot_site):
    """site-ul își servește pagina și refuză cererile stricate fără să întrebe serviciul"""
    site = await boot_site(verify_url='http://127.0.0.1:9', secret='x')

    page = await site.get('/')
    assert page.status == 200
    assert page.headers['Content-Type'].startswith('text/html')
    assert 'site.js' in page.text
    assert (await site.get('/site.js')).headers['Content-Type'].startswith('text/javascript')
    for route in ('/', '/site.js', '/site.css'):
        assert (await site.get(route)).headers['Cache-Control'] == 'no-cache', route
    assert (await site.get('/nu-exista.html')).status == 404
    assert (await site.get('/../server.py')).status == 404
    assert (await site.get('/api/messages')).body == {'messages': []}

    json_type = {'Content-Type': 'application/json'}
    assert (await site.send(data='{stricat', headers=json_type)).status == 400
    assert (await site.send(data='[1, 2]', headers=json_type)).body['error'] == 'bad_message'
    assert (await site.send(data='name=Ana&text=Salut&token=x')).body['error'] == 'bad_message'  # nu e JSON
    big = await site.send(data=json.dumps({'name': 'Ana', 'text': 'x' * 20_000, 'token': 'x'}), headers=json_type)
    assert big.status == 413
    # numele si mesajul sunt scurtate, nu refuzate
    long = await site.post({'name': 'A' * 100, 'text': 'b' * 1000, 'token': 'inventat'})
    assert long.body['error'] == 'verify_unreachable'
