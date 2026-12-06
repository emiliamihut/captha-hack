import asyncio
import json
import math
import random
import re
import time

import pytest

from device_channel import generate_device_key, public_key_of
from harness import Clock, Refused, circle, computed, human_session, wait
from server.channel import to_base64url
from server.ecou_verdict import judge
from server.errors import HttpError
from server.shared import VERSION, combine_verdicts, to_json

PHONE = 'Telefon de test'
CODE = re.compile(r'[A-Z2-9]{4}')


async def pair(app, sid):
    """Leaga un dispozitiv nou de sesiune."""
    device = await app.device()
    paired = await app.api('POST', f'/sessions/{sid}/device', {'code': device.code})
    assert paired.status == 200
    return device


def saved_records(app) -> list:
    files = sorted((app.data_dir / 'ecou').iterdir())
    return [json.loads(file.read_text(encoding='utf-8')) for file in files]


def test_verdictul_sesiunii():
    """verdictul sesiunii: un „bot” decide, altfel ajunge un „human”"""
    assert combine_verdicts([]) == 'pending'
    assert combine_verdicts(['unclear']) == 'unclear'
    assert combine_verdicts(['unclear', 'human']) == 'human'
    assert combine_verdicts(['human', 'bot']) == 'bot'


def test_json_ca_in_javascript():
    """ce se scrie pe disc si ce se trimite e JSON curat: NaN si infinit devin null"""
    assert to_json({'a': math.nan, 'b': [math.inf, 1.5], 'c': 'ț'}) == '{"a":null,"b":[null,1.5],"c":"ț"}'


async def test_sesiune_noua(boot):
    """o sesiune nouă listează probele, fără verdict și fără secrete"""
    app = await boot()
    created = await app.api('POST', '/sessions')
    assert created.status == 201
    assert [probe['id'] for probe in created.body['probes']] == ['haptic', 'ecou', 'brightness']
    assert created.body['verdict'] == 'pending'
    assert created.body['device'] is None
    assert all(probe['status'] == 'idle' and probe['result'] is None for probe in created.body['probes'])
    assert created.headers['Cache-Control'] == 'no-store'
    assert created.headers['X-Content-Type-Options'] == 'nosniff'
    assert 'Server' not in created.headers  # nu spune cu ce e facut serverul

    read = await app.api('GET', f"/sessions/{created.body['id']}")
    assert read.body == created.body
    assert (await app.api('GET', '/sessions/nu-exista')).status == 404


async def test_ecou_pornire_trimitere_salvare(boot):
    """ecou: pornire, trimitere, salvare pe disc și verdict"""
    clock = Clock(int(time.time() * 1000))
    app = await boot(now=clock)
    sid = (await app.session())['id']

    started = await app.api('POST', f'/sessions/{sid}/probes/ecou/start')
    assert started.status == 200
    # doua figuri diferite, fiecare de desenat de doua ori, din alt punct
    rounds = started.body['challenge']['rounds']
    assert started.body['challenge']['attempts'] == 2
    assert len(rounds) == 2
    assert rounds[0]['shape'] != rounds[1]['shape']
    assert rounds[0]['start'] != rounds[1]['start']
    for asked in rounds:
        assert sorted(asked) == ['prompt', 'shape', 'start']
    assert started.body['attemptsLeft'] == 2
    assert started.body['inconclusiveAttemptsLeft'] == 3
    active = (await app.api('GET', f'/sessions/{sid}')).body
    ecou = next(probe for probe in active['probes'] if probe['id'] == 'ecou')
    assert ecou['status'] == 'active' and ecou['result'] is None

    clock.time += 5000  # cat i-a luat omului sa deseneze
    sent = await app.api('POST', f'/sessions/{sid}/probes/ecou/submit', {
        'kind': 'test',
        'device': 'mouse',
        'attempts': [{'points': circle(), 'pointerType': 'mouse', 'trusted': True}, {'points': circle(40, 104)}, {'points': circle()}, {'points': circle()}],
    })
    assert sent.status == 200
    # cercuri calculate, parcurse cu viteza egala: nu le-a desenat o mana
    assert sent.body == {
        'done': True,
        'result': {'verdict': 'bot', 'message': 'Likely automated'},
        'attemptsLeft': 2,
        'inconclusiveAttemptsLeft': 3,
    }

    saved = saved_records(app)
    assert len(saved) == 1
    assert saved[0]['kind'] == 'test'
    assert saved[0]['challenge']['rounds'] == [{'shape': asked['shape'], 'start': asked['start']} for asked in rounds]
    assert len(saved[0]['attempts']) == 4
    assert saved[0]['attempts'][1] == {'points': circle(40, 104), 'pointerType': 'unknown', 'trusted': False}

    view = (await app.api('GET', f'/sessions/{sid}')).body
    assert view['verdict'] == 'bot'
    ecou = next(probe for probe in view['probes'] if probe['id'] == 'ecou')
    assert ecou['status'] == 'done'
    assert ecou['result'] == sent.body['result']

    # Proba s-a inchis: al doilea raspuns nu mai e primit.
    again = await app.api('POST', f'/sessions/{sid}/probes/ecou/submit', {'attempts': []})
    assert again.status == 409
    assert again.body['error'] == 'no_active_run'

    # Un verdict "bot" inchide sesiunea: proba nu mai porneste.
    retry = await app.api('POST', f'/sessions/{sid}/probes/ecou/start')
    assert retry.status == 403 and retry.body['error'] == 'access_denied'


async def test_dupa_bot_acces_refuzat(boot):
    """dupa un verdict „bot”, adresa nu mai primeste sesiuni pana trece blocarea"""
    clock = Clock()
    app = await boot(now=clock, bot_ban_ms=10 * 60_000)
    sid = (await app.session())['id']
    other = (await app.session())['id']  # ceruta inainte de verdict: ramane buna
    await app.api('POST', f'/sessions/{sid}/probes/ecou/start')
    sent = await app.api('POST', f'/sessions/{sid}/probes/ecou/submit', {'attempts': computed()})
    assert sent.body['result']['verdict'] == 'bot'

    refused = await app.api('POST', '/sessions')
    assert refused.status == 403 and refused.body['error'] == 'access_denied'
    assert (await app.api('GET', f'/sessions/{other}')).status == 200
    # alta adresa, venita prin tunel, nu e atinsa
    elsewhere = await app.api('POST', '/sessions', headers={'CF-Connecting-IP': '203.0.113.9'})
    assert elsewhere.status == 201

    clock.time += 10 * 60_000
    assert (await app.api('POST', '/sessions')).status == 201


async def test_fara_blocare_dupa_bot(boot):
    """BOT_BAN_MINUTES=0: sesiunea se inchide, dar adresa primeste alta"""
    app = await boot(bot_ban_ms=0)
    sid = (await app.session())['id']
    await app.api('POST', f'/sessions/{sid}/probes/ecou/start')
    await app.api('POST', f'/sessions/{sid}/probes/ecou/submit', {'attempts': computed()})
    assert (await app.api('POST', f'/sessions/{sid}/probes/ecou/start')).status == 403
    assert (await app.api('POST', '/sessions')).status == 201


async def test_ecou_refresh_pastreaza_limita_de_porniri(boot):
    app = await boot()
    sid = (await app.session())['id']
    probe_url = f'/sessions/{sid}/probes/ecou'

    for remaining in (2, 1, 0):
        started = await app.api('POST', f'{probe_url}/start')
        assert started.status == 200
        assert started.body['attemptsLeft'] == remaining
        assert started.body['inconclusiveAttemptsLeft'] == 3
        refreshed = await app.api('POST', f'{probe_url}/refresh')
        ecou = next(probe for probe in refreshed.body['probes'] if probe['id'] == 'ecou')
        assert ecou['status'] == 'idle'
        assert ecou['attemptsLeft'] == remaining

    refused = await app.api('POST', f'{probe_url}/start')
    assert refused.status == 429
    assert refused.body['error'] == 'no_attempts_left'


async def test_ecou_date_gresite_ca_forma(boot):
    """ecou: date greșite ca formă → 400, iar proba rămâne pornită"""
    app = await boot()
    sid = (await app.session())['id']
    await app.api('POST', f'/sessions/{sid}/probes/ecou/start')

    bodies = [
        {},
        [],
        # doar doua desene, cum cerea proba inainte, sau unul in plus
        {'attempts': computed()[:2]},
        {'attempts': [*computed(), {'points': circle()}]},
        {'attempts': [*computed()[:3], {'points': [[1, 2, 3]]}]},
        {'attempts': [*computed()[:3], {'points': [[x, y, 'acum'] for x, y, _ in circle()]}]},
        {'attempts': [*computed()[:3], 'un desen']},
        {'attempts': [*computed()[:3], {'points': [{'x': 1, 'y': 2}] * 10}]},
        {'attempts': [*computed()[:3], {'points': [[5, 5, index] for index in range(10)]}]},
    ]
    for body in bodies:
        refused = await app.api('POST', f'/sessions/{sid}/probes/ecou/submit', body)
        assert refused.status == 400, body
        assert refused.body['error'] == 'bad_payload'

    accepted = await app.api('POST', f'/sessions/{sid}/probes/ecou/submit', {'attempts': computed()})
    assert accepted.status == 200


async def test_ecou_datele_de_urmarire(boot):
    """ecou: datele de urmărire sunt păstrate, iar cele cu formă greșită sunt lăsate deoparte"""
    app = await boot()
    sid = (await app.session())['id']
    await app.api('POST', f'/sessions/{sid}/probes/ecou/start')

    points = [{'x': x, 'y': y, 't': t, 'type': 'pointermove', 'pressure': 0.5} for x, y, t in circle()]
    column = list(range(len(points)))
    buttons = [1 for _ in points]
    tracked = {
        'points': points, 'pointerType': 'mouse', 'trusted': True, 'reactionTime': 640,
        'channels': {'raw': column, 'buttons': buttons, 'twist': [1, 2], 'necunoscut': column},
        'board': [10, 20, 480, 300], 'dot': [120, 90],
        'mode': 'toggle', 'times': {'ready': 5, 'down': 645, 'up': 1141, 'click': [400, 480], 'stop': 1300},
        'approach': [[100, 80, -32, 0], [119, 90, -16, 0]], 'approachType': 'mouse',
        'misses': [[40, -30, 300]], 'discarded': {'cancel': 1, 'short': 0}, 'extraPointers': 0,
    }
    sent = await app.api('POST', f'/sessions/{sid}/probes/ecou/submit', {
        'v': 2,
        'device': 'mouse',
        'env': {'dpr': 2, 'viewport': [1280, 720], 'pointer': 'fine', 'hover': True, 'webdriver': 'nu', 'altceva': 1},
        'timeline': [['blur', 120]],
        'motion': [[1, 0, 0, 0, 0, 9.8, 0, None, None, None], ['rând greșit']],
        'attempts': [tracked, {'points': points, 'approach': 'nimic', 'board': [1, 2]}, {'points': points}, {'points': points}],
    })
    assert sent.status == 200

    saved = saved_records(app)[0]
    first, second = saved['attempts'][:2]
    # coloana de alta lungime si cea necunoscuta nu ajung pe disc
    assert first['channels'] == {'raw': column, 'buttons': buttons}
    assert first['board'] == tracked['board']
    assert first['dot'] == tracked['dot']
    assert first['times'] == tracked['times']
    assert first['mode'] == 'toggle'
    assert first['approach'] == tracked['approach']
    assert first['approachType'] == 'mouse'
    assert first['misses'] == tracked['misses']
    assert first['discarded'] == tracked['discarded']
    assert first['extraPointers'] == 0
    assert sorted(second) == ['duration', 'pointerType', 'points', 'trusted']

    assert saved['v'] == 2
    assert saved['env'] == {'dpr': 2, 'viewport': [1280, 720], 'pointer': 'fine', 'hover': True}
    assert saved['timeline'] == [['blur', 120]]
    assert 'motion' not in saved
    assert isinstance(saved['elapsedMs'], (int, float))


async def draw_as_human(app, clock, change=lambda payload: payload):
    """Trece proba Ecou cu desenele unui om adevarat; `change` le poate strica inainte."""
    sid = (await app.session())['id']
    challenge = (await app.api('POST', f'/sessions/{sid}/probes/ecou/start')).body['challenge']
    session = human_session(challenge)
    clock.time += session['elapsedMs']
    sent = await app.api('POST', f'/sessions/{sid}/probes/ecou/submit', change(session['payload']))
    assert sent.status == 200
    return sid, sent.body


@pytest.mark.parametrize('production', [False, True])
async def test_ecou_un_om_adevarat(boot, monkeypatch, production):
    """ecou: ambele analize și verdictul complet se salvează local"""
    monkeypatch.delenv('ECOU_REFERENCE', raising=False)
    clock = Clock(int(time.time() * 1000))
    app = await boot(now=clock, production=production)

    sid, sent = await draw_as_human(app, clock)
    assert sent == {
        'done': True,
        'result': {'verdict': 'human', 'message': 'Likely human'},
        'attemptsLeft': 2,
        'inconclusiveAttemptsLeft': 3,
    }
    view = (await app.api('GET', f'/sessions/{sid}')).body
    assert view['verdict'] == 'human'
    ecou = next(probe for probe in view['probes'] if probe['id'] == 'ecou')
    assert set(ecou) == {
        'id', 'title', 'description', 'needsDevice', 'status', 'attemptsLeft', 'inconclusiveAttemptsLeft', 'result',
    }
    assert ecou['status'] == 'done'
    assert ecou['result'] == sent['result']

    refreshed = (await app.api('POST', f'/sessions/{sid}/probes/ecou/refresh')).body
    refreshed_ecou = next(probe for probe in refreshed['probes'] if probe['id'] == 'ecou')
    assert refreshed_ecou == (ecou if production else {**ecou, 'status': 'idle', 'result': None})

    saved = saved_records(app)[0]
    judged = judge(saved)
    assert saved['verdict'] == saved['rulesVerdict'] == judged['verdict'] == sent['result']['verdict']
    assert saved['score'] == judged['score']
    assert saved['complete'] is judged['complete'] is True
    assert saved['respected'] is judged['respected'] is True
    checks = saved['checks']
    assert len(checks) == 69
    assert checks == json.loads(to_json(judged['checks']))
    assert {check.get('attempt') for check in checks} == {0, 1, 2, 3, None}
    assert {check.get('round') for check in checks} == {0, 1, None}
    assert any(isinstance(check['value'], (int, float)) and not isinstance(check['value'], bool) for check in checks)
    assert all(check['state'] == 'human' for check in checks if check['id'] == 'start')

    analyses = saved['analyses']
    assert len(analyses) == 2
    for analysis, asked in zip(analyses, saved['challenge']['rounds']):
        assert analysis['shape'] == asked['shape']
        assert 'score' in analysis
        assert len(analysis['metrics']['spatial']['ideals']) == 2
        assert len(analysis['metrics']['timed_model']) == 2
    assert all(attempt['points'] and attempt['times'] for attempt in saved['attempts'])
    assert saved['elapsedMs'] >= saved['claimedMs'] > 0

    record_name = next((app.data_dir / 'ecou').iterdir()).name
    for path in (f'/data/ecou/{record_name}', '/data/results.jsonl', '/server/ecou_verdict.py'):
        assert (await app.get(path)).status == 404


def fake_engine(folder, answer: dict, code: int = 0) -> str:
    """Un program care tine locul motorului de analiza: citeste runda si raspunde mereu la fel."""
    file = folder / 'motor-fals'
    file.write_text(f"#!/bin/sh\ncat > /dev/null\ncat <<'RASPUNS'\n{json.dumps(answer)}\nRASPUNS\nexit {code}\n", encoding='utf-8')
    file.chmod(0o755)
    return str(file)


async def test_ecou_motorul_de_analiza(boot, monkeypatch, tmp_path):
    """ecou: motorul de analiză poate doar să retragă un „human”; măsurătorile rămân pe disc"""
    clock = Clock(int(time.time() * 1000))
    logged = []
    app = await boot(now=clock, log=logged.append)
    metrics = {'spatial': {'memory': {'distance': 0.2}, 'ideals': [0.1, 0.3], 'speed_variability': 0.4}, 'pair': {'aligned_rmse': 0.05}}

    # motorul e de acord: ramane "human"
    answer = {'verdict': 'human', 'score': 0.9, 'calibrated': True, 'metrics': metrics}
    monkeypatch.setenv('ECOU_PYTHON', fake_engine(tmp_path, answer))
    sent = (await draw_as_human(app, clock))[1]
    assert sent['result'] == {'verdict': 'human', 'message': 'Likely human'}
    assert saved_records(app)[-1]['analyses'] == [answer, answer]

    # motorul, cu o referinta validata, nu e de acord: "human" e retras, dar nu devine "bot"
    monkeypatch.setenv('ECOU_PYTHON', fake_engine(tmp_path, {'verdict': 'unclear', 'score': 0.2, 'calibrated': True, 'metrics': metrics}))
    app.app.runner._memories.clear()  # altfel aceleasi desene ar fi luate drept redare
    assert (await draw_as_human(app, clock))[1]['result'] == {'verdict': 'unclear', 'message': 'Inconclusive'}
    saved = saved_records(app)[-1]
    assert saved['rulesVerdict'] == judge(saved)['verdict'] == 'human'
    assert saved['verdict'] == 'unclear'

    # fara referinta validata, parerea motorului nu schimba verdictul
    answer = {'verdict': 'unclear', 'score': None, 'calibrated': False, 'metrics': {'sampling_gap': True}}
    monkeypatch.setenv('ECOU_PYTHON', fake_engine(tmp_path, answer))
    app.app.runner._memories.clear()
    sent = (await draw_as_human(app, clock))[1]
    assert sent['result']['verdict'] == 'human'
    assert saved_records(app)[-1]['analyses'] == [answer, answer]
    assert logged == []

    # un motor care pica sau raspunde altceva e trecut in jurnal, iar regulile serverului decid singure
    for answer, code in (({'verdict': 'human', 'metrics': metrics}, 2), ({'verdict': 'bot', 'metrics': metrics}, 0), ({'verdict': 'human'}, 0)):
        logged.clear()
        monkeypatch.setenv('ECOU_PYTHON', fake_engine(tmp_path, answer, code))
        app.app.runner._memories.clear()
        sent = (await draw_as_human(app, clock))[1]
        assert sent['result']['verdict'] == 'human'
        assert saved_records(app)[-1]['analyses'] == [None, None]
        assert len(logged) == 2 and all('Motorul Ecou' in str(error) for error in logged)


def wobbly(seed: float) -> list:
    """Un desen neregulat, cu ritm neregulat; alt `seed`, alt desen."""
    t = 0
    points = []
    for index in range(48):
        angle = index / 48 * 2 * math.pi
        radius = 100 * (1 + 0.2 * math.sin(3 * angle + seed) + 0.1 * math.cos(seed * angle))
        if index > 0:
            t += 12 + 6 * math.sin(index * 0.4 + seed)
        points.append([300 + radius * math.cos(angle), 200 + radius * math.sin(angle), t])
    return points


async def test_ecou_desen_redat(boot):
    """ecou: un desen redat în altă sesiune, chiar mutat, mărit și rotit, e „bot”"""
    clock = Clock(int(time.time() * 1000))
    app = await boot(now=clock)

    assert (await draw_as_human(app, clock))[1]['result']['verdict'] == 'human'

    # aceeasi inregistrare, cu fiecare desen marit si rotit in jurul punctului de pornire,
    # iar unul intors si in oglinda
    cos, sin = math.cos(0.5), math.sin(0.5)

    def turned(attempt, flip):
        x, y = attempt['dot']
        return [{
            **point,
            'x': x + 1.5 * (flip * (point['x'] - x) * cos - (point['y'] - y) * sin),
            'y': y + 1.5 * (flip * (point['x'] - x) * sin + (point['y'] - y) * cos),
        } for point in attempt['points']]

    def change(payload):
        return {**payload, 'attempts': [
            {**attempt, 'points': turned(attempt, -1 if index == 1 else 1)} for index, attempt in enumerate(payload['attempts'])
        ]}

    replayed = (await draw_as_human(app, clock, change))[1]['result']
    assert replayed == {'verdict': 'bot', 'message': 'Likely automated'}

    assert sorted((record['replay'] for record in saved_records(app)), key=str) == sorted(['same', None], key=str)


async def test_ecou_raspuns_prea_rapid(boot):
    """ecou: un răspuns sosit mai repede decât au durat desenele e „bot”"""
    clock = Clock(int(time.time() * 1000))
    app = await boot(now=clock)
    sid = (await app.session())['id']
    await app.api('POST', f'/sessions/{sid}/probes/ecou/start')

    # patru desene de cate o jumatate de secunda, sosite dupa 100 ms
    clock.time += 100
    sent = await app.api('POST', f'/sessions/{sid}/probes/ecou/submit', {'attempts': [{'points': wobbly(seed)} for seed in (1, 2, 3, 4)]})
    assert sent.body['result']['verdict'] == 'bot'

    saved = saved_records(app)[0]
    assert saved['elapsedMs'] == 100
    assert saved['claimedMs'] > 1000


async def test_ecou_eticheta_de_colectare(boot, monkeypatch):
    """ecou: eticheta de colectare e primită doar când serverul strânge date"""
    app = await boot(bot_ban_ms=0)

    async def labelled():
        sid = (await app.session())['id']
        await app.api('POST', f'/sessions/{sid}/probes/ecou/start')
        await app.api('POST', f'/sessions/{sid}/probes/ecou/submit', {
            'kind': 'human', 'participantId': 'p07', 'device': 'trackpad',
            'attempts': [{'points': wobbly(random.random() * 100)} for _ in range(4)],
        })
        return saved_records(app)[-1]

    plain = await labelled()
    assert plain['kind'] == 'unlabeled'
    assert 'participantId' not in plain
    assert plain['device'] == 'trackpad'

    monkeypatch.setenv('ECOU_COLLECT', '1')
    collected = await labelled()
    assert collected['kind'] == 'human'
    assert collected['participantId'] == 'p07'


class Slow:
    id = 'slow'
    title = 'Lentă'
    description = ''
    max_attempts = 2
    ttl_ms = 30

    def start(self, ctx):
        return {}

    def submit(self, ctx, payload):
        return {'result': {'verdict': 'human'}}


async def test_proba_expirata(boot):
    """o probă expirată nu mai primește răspuns"""
    app = await boot(probes={'slow': Slow()})
    sid = (await app.session())['id']

    await app.api('POST', f'/sessions/{sid}/probes/slow/start')
    await wait(60)
    late = await app.api('POST', f'/sessions/{sid}/probes/slow/submit', {})
    assert late.status == 410
    assert late.body['error'] == 'expired'

    await app.api('POST', f'/sessions/{sid}/probes/slow/start')
    on_time = await app.api('POST', f'/sessions/{sid}/probes/slow/submit', {})
    assert on_time.body['result']['verdict'] == 'human'
    assert on_time.body['result']['score'] is None


class Steps:
    id = 'steps'
    title = 'Pași'
    description = ''
    max_attempts = 3
    ttl_ms = 5000

    def start(self, ctx):
        ctx.secret['left'] = 2
        return {'step': 1}

    async def submit(self, ctx, payload):
        if payload.get('fail'):
            raise HttpError(400, 'bad_payload', 'Nu așa.')
        if payload.get('broken'):
            return {'result': {'verdict': 'poate'}}
        ctx.secret['left'] -= 1
        if ctx.secret['left'] > 0:
            return {'next': {'step': 2}}
        return {'result': {'verdict': 'bot', 'score': 0.1, 'details': {'why': 'test'}}}


async def test_proba_in_mai_multi_pasi(boot):
    """o probă în mai mulți pași, un secret ținut pe server și un verdict invalid"""
    app = await boot(probes={'steps': Steps()})
    sid = (await app.session())['id']

    def submit(body):
        return app.api('POST', f'/sessions/{sid}/probes/steps/submit', body)

    assert (await submit({})).status == 409  # nepornita
    assert (await app.api('POST', f'/sessions/{sid}/probes/steps/start')).body['challenge'] == {'step': 1}

    assert (await submit({'fail': True})).status == 400
    broken = await submit({'broken': True})
    assert broken.status == 500
    assert broken.body['error'] == 'server_error'

    first = await submit({})
    assert first.body['done'] is False
    assert first.body['challenge'] == {'step': 2}
    second = await submit({})
    assert second.body['done'] is True
    result = second.body['result']
    assert {'verdict': result['verdict'], 'score': result['score'], 'details': result['details']} == {
        'verdict': 'bot', 'score': 0.1, 'details': {'why': 'test'},
    }
    assert (await app.api('GET', f'/sessions/{sid}')).body['verdict'] == 'bot'
    assert (await app.api('POST', f'/sessions/{sid}/probes/nimic/start')).status == 404


async def test_legarea(boot):
    """legarea: cod greșit, prea multe încercări, un dispozitiv pe sesiune"""
    app = await boot(max_pair_tries=3)
    first = await app.session()
    second = await app.session()
    device = await app.device()

    assert (await app.api('POST', f"/sessions/{first['id']}/device", {'code': 'ZZZZ'})).status == 404
    assert (await app.api('POST', f"/sessions/{first['id']}/device", {})).status == 404

    # Codul se poate tasta cu litere mici si cu spatii.
    spaced = f'{device.code[:2].lower()} {device.code[2:].lower()}'
    assert (await app.api('POST', f"/sessions/{first['id']}/device", {'code': spaced})).status == 200

    # Codul a fost folosit: alta sesiune nu mai poate lua dispozitivul.
    assert (await app.api('POST', f"/sessions/{second['id']}/device", {'code': device.code})).status == 404

    # Sesiunea legata nu primeste al doilea dispozitiv.
    other = await app.device()
    refused = await app.api('POST', f"/sessions/{first['id']}/device", {'code': other.code})
    assert refused.status == 409
    assert refused.body['error'] == 'device_already_bound'

    # A doua sesiune a incercat deja un cod; inca doua gresite si limita de trei e atinsa.
    await app.api('POST', f"/sessions/{second['id']}/device", {'code': 'AAAA'})
    await app.api('POST', f"/sessions/{second['id']}/device", {'code': 'BBBB'})
    blocked = await app.api('POST', f"/sessions/{second['id']}/device", {'code': other.code})
    assert blocked.status == 429
    assert blocked.body['error'] == 'too_many_pair_tries'


async def test_dispozitivul_se_elibereaza_si_revine(boot):
    """dispozitivul se poate elibera, deconecta și reconecta"""
    app = await boot()
    sid = (await app.session())['id']
    device = await app.device()
    await app.api('POST', f'/sessions/{sid}/device', {'code': device.code})
    await device.states.next()

    # Deconectat: legatura ramane, dar proba haptica nu porneste.
    await device.socket.close()
    await wait(50)
    assert (await app.api('GET', f'/sessions/{sid}')).body['device'] == {'name': PHONE, 'connected': False, 'ready': False, 'haptics': True}
    assert (await app.api('POST', f'/sessions/{sid}/probes/haptic/start')).body['error'] == 'device_required'

    # Aceeasi cheie: revine in aceeasi sesiune, fara cod nou.
    back = await app.device(keys=device.keys)
    assert back.code is None
    assert (await app.api('GET', f'/sessions/{sid}')).body['device']['connected'] is True

    await back.socket.emit('device:release')
    released = await back.states.next()
    assert released['paired'] is False
    assert CODE.fullmatch(released['code'])
    assert (await app.api('GET', f'/sessions/{sid}')).body['device'] is None


async def test_sesiunea_noua_pastreaza_dispozitivul(boot):
    """sesiunea nouă a aceluiași browser păstrează dispozitivul"""
    app = await boot()
    old = await app.session()
    device = await pair(app, old['id'])

    following = await app.session({'previous': old['id']})
    assert following['device'] == {'name': PHONE, 'connected': True, 'ready': True, 'haptics': True}
    assert (await app.api('GET', f"/sessions/{old['id']}")).body['device'] is None

    await app.api('POST', f"/sessions/{following['id']}/probes/haptic/start")
    assert (await device.messages.next())['type'] == 'play'


async def test_sesiune_expirata(boot):
    """o sesiune expirată dispare și își eliberează dispozitivul"""
    clock = Clock()
    app = await boot(now=clock, session_ttl_ms=1000)
    sid = (await app.session())['id']
    device = await pair(app, sid)
    await device.states.next()

    clock.time += 1001
    assert (await app.api('GET', f'/sessions/{sid}')).status == 404
    released = await device.states.next()
    assert released['paired'] is False
    assert CODE.fullmatch(released['code'])


async def test_socket_refuzuri(boot):
    """socket: sesiune necunoscută, rol greșit și dispozitiv fără o cheie publică bună"""
    app = await boot()

    async def refusal(auth):
        try:
            await app.socket(auth).connect()
        except Refused as refused:
            return str(refused)
        return 'connected'

    public_key = public_key_of(generate_device_key())
    off_curve = to_base64url(bytes([4]) + bytes([7]) * 64)

    assert await refusal({'role': 'page', 'sessionId': 'nu-exista'}) == 'session_not_found'
    assert await refusal({'role': 'altceva'}) == 'bad_role'
    assert await refusal({}) == 'bad_role'
    # protocolul vechi: un token ales de dispozitiv nu mai e o identitate
    assert await refusal({'role': 'device', 'token': 'y' * 40}) == 'bad_device_key'
    assert await refusal({'role': 'device', 'v': VERSION}) == 'bad_device_key'
    assert await refusal({'role': 'device', 'v': 1, 'publicKey': public_key}) == 'bad_device_key'
    assert await refusal({'role': 'device', 'v': True, 'publicKey': public_key}) == 'bad_device_key'
    assert await refusal({'role': 'device', 'v': VERSION, 'publicKey': public_key[1:]}) == 'bad_device_key'
    assert await refusal({'role': 'device', 'v': VERSION, 'publicKey': off_curve}) == 'bad_device_key'
    assert await refusal({'role': 'device', 'v': VERSION, 'publicKey': 42}) == 'bad_device_key'
    # o cheie buna trece de poarta; dovada si inscrierea vin dupa (test_security.py)
    assert await refusal({'role': 'device', 'v': VERSION, 'publicKey': public_key}) == 'connected'


async def test_dispozitiv_care_nu_raspunde_la_salut(boot):
    """un dispozitiv care nu răspunde la salut e refuzat după termen"""
    app = await boot()
    app.app.devices.handshake_ms = 150
    socket = app.socket({'role': 'device', 'v': VERSION, 'publicKey': public_key_of(generate_device_key())})
    refused = socket.inbox('device:refused')
    gone = socket.inbox('disconnect')
    done = asyncio.Event()
    socket.answer('device:challenge', lambda challenge: done.wait())  # primeste salutul si tace
    await socket.connect()
    assert (await refused.next())['error'] == 'handshake_failed'
    await gone.next()  # serverul inchide conexiunea
    done.set()
    assert app.enrollment.count() == 0


async def test_tokenul(boot):
    """tokenul: un verdict, o singură folosire, doar cu secretul site-ului"""
    clock = Clock(int(time.time() * 1000))
    app = await boot(site_secret='secretul-site-ului', return_origins=['http://site.test'], now=clock)
    sid = (await app.session())['id']

    def verify(body):
        return app.api('POST', '/siteverify', body)

    early = await app.api('POST', f'/sessions/{sid}/token')
    assert early.status == 409
    assert early.body['error'] == 'no_verdict'

    await app.api('POST', f'/sessions/{sid}/probes/ecou/start')
    clock.time += 5000
    await app.api('POST', f'/sessions/{sid}/probes/ecou/submit', {'attempts': computed()})

    for return_url in ('http://alt-site.test/', 'javascript:alert(1)', 'nu e adresă', 42, None, 'http://site.test.evil.example/'):
        refused = await app.api('POST', f'/sessions/{sid}/token', {'returnUrl': return_url})
        assert refused.status == 400, return_url
        assert refused.body['error'] == 'return_not_allowed'

    issued = await app.api('POST', f'/sessions/{sid}/token', {'returnUrl': 'http://site.test/carte?pagina=2'})
    assert issued.status == 201
    assert issued.body['redirect'] == f"http://site.test/carte?pagina=2&token={issued.body['token']}"
    assert (await app.api('POST', f'/sessions/{sid}/token')).body['error'] == 'token_already_issued'

    assert (await verify({'secret': 'gresit', 'token': issued.body['token']})).status == 401
    assert (await verify({'token': issued.body['token']})).status == 401

    first = await verify({'secret': 'secretul-site-ului', 'token': issued.body['token']})
    assert first.body == {'success': True, 'verdict': 'bot', 'probes': {'haptic': None, 'ecou': 'bot', 'brightness': None}}
    second = await verify({'secret': 'secretul-site-ului', 'token': issued.body['token']})
    assert second.body == {'success': False, 'error': 'invalid_or_used_token'}
    assert (await verify({'secret': 'secretul-site-ului'})).body == {'success': False, 'error': 'invalid_or_used_token'}


async def test_tokenul_fara_adresa_de_intoarcere(boot):
    """tokenul fără adresă de întoarcere nu trimite nicăieri; adresa goală primește „/”"""
    app = await boot(return_origins=['http://site.test'], bot_ban_ms=0)
    for body, redirect in (({}, None), ({'returnUrl': 'http://site.test'}, 'http://site.test/?token={token}')):
        sid = (await app.session())['id']
        await app.api('POST', f'/sessions/{sid}/probes/ecou/start')
        await app.api('POST', f'/sessions/{sid}/probes/ecou/submit', {'attempts': computed()})
        issued = await app.api('POST', f'/sessions/{sid}/token', body)
        assert issued.status == 201
        assert issued.body['redirect'] == (redirect.format(token=issued.body['token']) if redirect else None)
        assert issued.body['expiresAt'] > time.time() * 1000


async def test_tokenul_expira(boot):
    """tokenul expiră"""
    clock = Clock(5_000_000)
    app = await boot(now=clock, token_ttl_ms=1000)
    sid = (await app.session())['id']
    await app.api('POST', f'/sessions/{sid}/probes/ecou/start')
    await app.api('POST', f'/sessions/{sid}/probes/ecou/submit', {'attempts': computed()})
    token = (await app.api('POST', f'/sessions/{sid}/token')).body['token']

    clock.time += 1001
    late = await app.api('POST', '/siteverify', {'secret': app.config.site_secret, 'token': token})
    assert late.body == {'success': False, 'error': 'expired_token'}


async def test_limita_de_sesiuni_si_cereri_stricate(boot):
    """limita de sesiuni pe minut și cereri care nu pot fi citite"""
    app = await boot(sessions_per_minute=2)
    assert (await app.api('POST', '/sessions')).status == 201
    assert (await app.api('POST', '/sessions')).status == 201
    refused = await app.api('POST', '/sessions')
    assert refused.status == 429
    assert refused.body['error'] == 'too_many_sessions'

    for body in ('{ nu e json', '"text"', '7'):
        broken = await app.post_raw('/api/sessions', body)
        assert broken.status == 400, body
        assert broken.body['error'] == 'bad_request'
    # un corp prea mare e refuzat inainte sa fie citit tot
    huge = await app.post_raw('/api/sessions', '{"previous":"' + 'a' * (2 * 1024 * 1024) + '"}')
    assert huge.status == 413
    assert huge.body['error'] == 'bad_request'

    assert (await app.api('GET', '/altceva')).body['error'] == 'not_found'
    # o ruta cunoscuta, chemata cu alta metoda, nu exista
    wrong_method = await app.api('GET', '/sessions')
    assert wrong_method.status == 404
    assert wrong_method.body['error'] == 'not_found'


async def test_ecou_interfata_publica(boot):
    """ecou: desenele apar înainte de trimitere, iar pagina afișează verdictul public"""
    app = await boot()
    assert (await app.get('/ecou/result.js')).status == 404
    assets = []
    for path in ('/ecou/', '/ecou/ecou.js', '/ecou/capture.js', '/css/base.css', '/js/probe.js'):
        response = await app.get(path)
        assert response.status == 200
        assets.append(response.body.decode('utf-8'))
    page, script, capture, css, shared_probe = assets
    assert '<section id="outcome"' in page and 'aria-live="polite"' in page
    for label in ('Submit drawings', 'Verifying…', 'Try again'):
        assert label in script
    assert 'renderDrawing(item, rounds[Math.floor(index / perRound)].shape, index)' in script
    assert 'stroke(new Path2D(outline))' in script
    assert 'replaceChildren(drawings, submitButton)' in script
    assert re.search(r'async function submit\(payload\)\s*\{\s*probe\.stage\.replaceChildren\(\);', script)
    assert 'probe.showResult(result)' in script
    assert "location.replace('/')" in shared_probe
    assert "text: 'Continue'" in shared_probe
    for private in ('radiografie', 'result.js', 'preview', 'analysisResult', 'drawingResult', 'ecou-overlay', 'ecou-checks', 'ecou-marks'):
        assert not any(private.lower() in asset.lower() for asset in assets)
    for output in ('localStorage', 'sessionStorage', 'console.'):
        assert not any(output in asset for asset in (script, capture, shared_probe))


async def test_paginile_si_fisierele_comune(boot):
    """paginile și fișierele comune sunt servite"""
    app = await boot()
    routes = ['/', '/haptic/', '/ecou/', '/brightness/', '/privacy.html', '/fonts/inter.woff2', '/device/', '/css/base.css', '/js/api.js', '/shared/verdict.js',
              '/shared/haptic.js', '/shared/brightness.js', '/shared/device-channel.js', '/socket.io/socket.io.esm.min.js']
    for route in routes:
        response = await app.get(route)
        assert response.status == 200, route
        assert response.headers['X-Content-Type-Options'] == 'nosniff'
        assert 'Server' not in response.headers
    script = await app.get('/shared/verdict.js')
    assert 'javascript' in script.headers['Content-Type']
    assert 'javascript' in (await app.get('/socket.io/socket.io.esm.min.js')).headers['Content-Type']
    assert (await app.get('/')).headers['Content-Type'] == 'text/html; charset=utf-8'
    assert (await app.get('/css/base.css')).headers['Content-Type'] == 'text/css; charset=utf-8'

    # un folder cerut fara "/" la sfarsit trimite la adresa buna
    moved = await app.get('/haptic')
    assert moved.status == 301
    assert moved.headers['Location'] == '/haptic/'

    for route in ('/nu-exista', '/..%2Fpackage.json', '/shared/..%2Fserver%2Fconfig.js', '/shared/../server/app.py',
                  '/.gitignore', '/js/api.js/', '/js', '/shared'):
        assert (await app.get(route)).status in (301, 404), route
    for route in ('/nu-exista', '/..%2Fpackage.json', '/shared/..%2Fserver%2Fconfig.js'):
        missing = await app.get(route)
        assert missing.status == 404, route
        assert missing.body.decode('utf-8') == 'Pagina nu există.'
    info = await app.api('GET', '/info')
    assert isinstance(info.body['lanUrls'], list)
    assert isinstance(info.body['helperApp'], bool)


async def test_browserul_nu_ramane_cu_fisiere_vechi(boot):
    """browserul reverifică fișierele la fiecare încărcare, iar unul rămas cu copii vechi le aruncă"""
    app = await boot()
    # fara antet, browserul ghiceste cat sa pastreze fisierul si amesteca pagini noi cu scripturi vechi
    for route in ('/', '/haptic/', '/haptic', '/privacy.html', '/css/base.css', '/js/api.js', '/shared/verdict.js',
                  '/socket.io/socket.io.esm.min.js', '/fonts/inter.woff2', '/nu-exista'):
        assert (await app.get(route)).headers['Cache-Control'] == 'no-cache', route
    assert (await app.api('GET', '/info')).headers['Cache-Control'] == 'no-store'

    # copia la zi: raspuns scurt, fara nimic de aruncat
    page = await app.get('/')
    assert 'Clear-Site-Data' not in page.headers
    held = {'If-None-Match': page.headers['ETag'], 'If-Modified-Since': page.headers['Last-Modified']}
    same = await app.get('/', headers=held)
    assert same.status == 304
    assert same.body == b''
    assert same.headers['Cache-Control'] == 'no-cache'
    assert 'Clear-Site-Data' not in same.headers
    script = await app.get('/js/api.js')
    assert (await app.get('/js/api.js', headers={'If-None-Match': script.headers['ETag']})).status == 304

    # o pagina mai veche decat fisierul: browserul arunca tot ce a pastrat de la site
    old = await app.get('/', headers={'If-None-Match': '"veche"', 'If-Modified-Since': 'Thu, 01 Jan 2026 00:00:00 GMT'})
    assert old.status == 200
    assert old.body == page.body
    assert old.headers['Clear-Site-Data'] == '"cache"'
    assert (await app.get('/ecou/', headers={'If-Modified-Since': 'Thu, 01 Jan 2026 00:00:00 GMT'})).headers['Clear-Site-Data'] == '"cache"'
    # la fel la reincarcarea completa (Cmd+Shift+R)
    hard = await app.get('/', headers={'Cache-Control': 'no-cache', 'Pragma': 'no-cache'})
    assert hard.status == 200
    assert hard.headers['Clear-Site-Data'] == '"cache"'
    # doar paginile cer asta, nu fiecare fisier
    for headers in ({'If-Modified-Since': 'Thu, 01 Jan 2026 00:00:00 GMT'}, {'Cache-Control': 'no-cache'}):
        changed = await app.get('/js/api.js', headers=headers)
        assert changed.status == 200
        assert 'Clear-Site-Data' not in changed.headers
    # o data stricata in antet nu strica raspunsul
    odd = await app.get('/', headers={'If-Modified-Since': 'ieri'})
    assert odd.status == 200
    assert 'Clear-Site-Data' not in odd.headers


async def test_descarcarea_aplicatiei_helper(boot, tmp_path):
    """aplicația helper se descarcă doar dacă a fost construită, și dintr-un dosar cu punct"""
    file = tmp_path / '.cache' / 'app' / 'EstiUman-Helper-mac.zip'
    app = await boot(helper_app_file=file)
    assert (await app.api('GET', '/info')).body['helperApp'] is False
    missing = await app.get('/download/helper-mac.zip')
    assert missing.status == 404
    assert 'npm run app' in missing.body.decode('utf-8')

    file.parent.mkdir(parents=True)
    file.write_bytes(b'PK\x03\x04 arhiva de test')
    assert (await app.api('GET', '/info')).body['helperApp'] is True
    found = await app.get('/download/helper-mac.zip')
    assert found.status == 200
    assert found.body == b'PK\x03\x04 arhiva de test'
    assert found.headers['Content-Type'] == 'application/zip'
    assert found.headers['Content-Disposition'] == 'attachment; filename=EstiUman-Helper-mac.zip'


async def test_codul_qr(boot):
    """codul QR: doar pagina de dispozitiv a acestui server, eventual cu token de legare"""
    app = await boot()
    host = app.url.split('//')[1]

    def qr(url):
        return app.get('/api/qr', params={'url': url})

    for url in (f'{app.url}/device/', f"{app.url}/device/#pair={'a' * 22}"):
        ok = await qr(url)
        assert ok.status == 200, url
        assert ok.headers['Content-Type'].startswith('image/svg+xml')
        assert ok.body.decode('utf-8').startswith('<svg ')

    refused = [
        '',
        'https://altceva.example/device/',
        f'{app.url}/login',
        f'{app.url}/device/?x=1',
        f'{app.url}/device/#key=secret',
        f'http://a:b@{host}/device/',
        'javascript:alert(1)//device/',
        f"{app.url}/device/#pair={'a' * 300}",
        f"{app.url}/device/#pair={'ă' * 22}",
        f'ftp://{host}/device/',
        f'{app.url}/device/\n',
    ]
    for url in refused:
        assert (await qr(url)).status == 400, url
    assert (await app.get('/api/qr')).status == 400


async def test_legarea_din_qr(boot):
    """legarea din QR: tokenul leagă direct telefonul, o singură dată"""
    clock = Clock()
    app = await boot(now=clock)
    sid = (await app.session())['id']

    def link(session_id):
        return app.api('POST', f'/sessions/{session_id}/pair-link')

    def scan(device, token):
        return device.socket.call('device:pair', token)

    first = await link(sid)
    assert first.status == 201
    assert re.fullmatch(r'[A-Za-z0-9_-]{22}', first.body['token'])
    assert first.body['ttlMs'] == 10 * 60_000

    # telefonul deschide /device/#pair=<token>: legat fara cod tastat
    phone = await app.device()
    assert await scan(phone, first.body['token']) == {'ok': True}
    assert (await phone.states.next())['paired'] is True
    assert (await app.api('GET', f'/sessions/{sid}')).body['device']['connected'] is True

    # tokenul merge o singura data; sesiunea legata nu ia alt telefon
    other = await app.device()
    assert await scan(other, first.body['token']) == {'ok': False, 'error': 'pair_link_expired'}
    assert await scan(other, (await link(sid)).body['token']) == {'ok': False, 'error': 'device_already_bound'}

    # scanarea muta telefonul legat pe sesiunea noua
    newer = await app.session()
    assert await scan(phone, (await link(newer['id'])).body['token']) == {'ok': True}
    assert (await phone.states.next())['paired'] is False
    assert (await phone.states.next())['paired'] is True
    assert (await app.api('GET', f'/sessions/{sid}')).body['device'] is None
    assert (await app.api('GET', f"/sessions/{newer['id']}")).body['device']['connected'] is True

    # pagina elibereaza telefonul: el primeste un cod nou
    released = await app.api('DELETE', f"/sessions/{newer['id']}/device")
    assert released.status == 200
    assert released.body['device'] is None
    unpaired = await phone.states.next()
    assert unpaired['paired'] is False
    assert CODE.fullmatch(unpaired['code'])

    # un link nou il anuleaza pe cel vechi; un link expira; gunoiul e refuzat
    old = await link(sid)
    current = await link(sid)
    assert await scan(other, old.body['token']) == {'ok': False, 'error': 'pair_link_expired'}
    clock.time += current.body['ttlMs'] + 1
    assert await scan(other, current.body['token']) == {'ok': False, 'error': 'pair_link_expired'}
    assert await scan(other, 42) == {'ok': False, 'error': 'pair_link_expired'}
    assert (await link('nu-exista')).status == 404
