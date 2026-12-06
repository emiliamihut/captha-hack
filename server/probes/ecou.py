"""Proba Ecou: doua figuri, fiecare desenata de doua ori. Serverul alege figurile si
punctele de pornire, pagina trimite traseele, iar verdictul se da pe toate desenele."""

from __future__ import annotations

import asyncio
import math
import os
import secrets
import uuid

from ..analyze_ecou import analyze_ecou
from ..ecou_replay import ReplayMemory
from ..ecou_verdict import judge
from ..errors import HttpError
from ..store import iso_now

SHAPES = (
    {'id': 'circle', 'prompt': 'Desenează un cerc dintr-o singură mișcare'},
    {'id': 'heart', 'prompt': 'Desenează o inimă dintr-o singură mișcare'},
    {'id': 'star', 'prompt': 'Desenează o stea în cinci colțuri dintr-o singură mișcare'},
)
# Doua figuri diferite, fiecare desenata de doua ori: patru desene pe sesiune.
ROUNDS = 2
ATTEMPTS = 2
TOTAL = ROUNDS * ATTEMPTS
# cat de departe e al doilea punct de pornire de primul, ca fractiune din panza
START_GAP = 0.12
MIN_POINTS = 8
MAX_POINTS = 5000

MAX_APPROACH = 600
MAX_MISSES = 20
MAX_TIMELINE = 200
MAX_MOTION = 1500
# Coloanele pe care pagina le poate trimite pe langa puncte, aliniate cu ele.
CHANNELS = (
    'raw', 'arrival', 'frame', 'buttons', 'movementX', 'movementY', 'screenX', 'screenY',
    'twist', 'tangentialPressure', 'altitudeAngle', 'azimuthAngle',
)
ENV_NUMBERS = ('dpr', 'scale', 'maxTouchPoints', 'frameMs')
ENV_PAIRS = ('viewport', 'screen')
ENV_FLAGS = ('anyFine', 'anyCoarse', 'hover', 'coalesced', 'secure', 'webdriver')
ENV_LABELS = ('pointer', 'motion')


def _bad(message: str) -> HttpError:
    return HttpError(400, 'bad_payload', message)


def _finite(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _time_of(point):
    return point[2] if isinstance(point, list) else point['t']


def _label(value, fallback=None):
    return value.strip()[:40] if isinstance(value, str) and value.strip() else fallback


# Datele de mai jos sunt optionale: ce nu are forma asteptata e lasat deoparte, nu refuzat.

def _number(value) -> bool:
    return _finite(value) and abs(value) < 1e9


def _cell(value) -> bool:
    return value is None or _number(value)


def _count(value) -> bool:
    return _finite(value) and float(value).is_integer() and 0 <= value < 1e6


def _numbers(value, length: int):
    """Un sir de exact `length` numere."""
    return value if isinstance(value, list) and len(value) == length and all(_number(item) for item in value) else None


def _rows(value, width: int, most: int):
    """Randuri de cate `width` numere (sau None), cel mult `most`."""
    ok = isinstance(value, list) and len(value) <= most and all(
        isinstance(row, list) and len(row) == width and all(_cell(item) for item in row) for row in value
    )
    return value if ok else None


def _defined(entries) -> dict:
    """Pastreaza din `entries` doar valorile care exista."""
    return {key: value for key, value in entries if value is not None}


def _dict(value) -> dict:
    return value if isinstance(value, dict) else {}


def _read_extras(raw: dict, length: int) -> dict:
    sent = _dict(raw.get('channels'))
    channels = {}
    for key in CHANNELS:
        column = sent.get(key)
        if isinstance(column, list) and len(column) == length and all(_cell(item) for item in column):
            channels[key] = column
    times = _dict(raw.get('times'))
    ready, down, up, click, stop = (times.get(key) for key in ('ready', 'down', 'up', 'click', 'stop'))
    # desenul pornit si oprit cu cate un clic: cand au fost clicurile
    clicks = {'click': click, 'stop': stop} if _numbers(click, 2) is not None and _number(stop) else {}
    discarded = _dict(raw.get('discarded'))
    cancel, short = discarded.get('cancel'), discarded.get('short')
    return _defined([
        ('channels', channels or None),
        ('board', _numbers(raw.get('board'), 4)),
        ('dot', _numbers(raw.get('dot'), 2)),
        ('times', {'ready': ready, 'down': down, 'up': up, **clicks} if all(_number(item) for item in (ready, down, up)) else None),
        ('approach', _rows(raw.get('approach'), 4, MAX_APPROACH)),
        ('approachType', _label(raw.get('approachType'))),
        ('misses', _rows(raw.get('misses'), 3, MAX_MISSES)),
        ('discarded', {'cancel': cancel, 'short': short} if _count(cancel) and _count(short) else None),
        ('extraPointers', raw.get('extraPointers') if _count(raw.get('extraPointers')) else None),
        ('mode', raw.get('mode') if raw.get('mode') in ('hold', 'toggle') else None),
        ('truncated', True if raw.get('truncated') is True else None),
    ])


def _read_context(payload: dict) -> dict:
    """Ce spune pagina despre sesiune: mediul, intreruperile si senzorii de miscare."""
    env = _dict(payload.get('env'))
    clean_env = _defined([
        *((key, env.get(key) if _number(env.get(key)) else None) for key in ENV_NUMBERS),
        *((key, _numbers(env.get(key), 2)) for key in ENV_PAIRS),
        *((key, env.get(key) if isinstance(env.get(key), bool) else None) for key in ENV_FLAGS),
        *((key, _label(env.get(key))) for key in ENV_LABELS),
    ])
    sent = payload.get('timeline')
    timeline = None
    if isinstance(sent, list) and len(sent) <= MAX_TIMELINE and all(
        isinstance(row, list) and len(row) == 2 and _label(row[0]) and _number(row[1]) for row in sent
    ):
        timeline = [[_label(kind), time] for kind, time in sent]
    return _defined([
        ('v', payload.get('v') if _count(payload.get('v')) else None),
        ('env', clean_env or None),
        ('timeline', timeline),
        ('motion', _rows(payload.get('motion'), 10, MAX_MOTION)),
    ])


def _read_attempt(raw) -> dict:
    points = raw.get('points') if isinstance(raw, dict) else None
    if not isinstance(points, list) or len(points) < MIN_POINTS or len(points) > MAX_POINTS:
        raise _bad(f'Fiecare încercare are între {MIN_POINTS} și {MAX_POINTS} de puncte.')
    legacy = isinstance(points[0], list)
    last_time = 0
    first = None
    moved = False
    clean_points = []
    for point in points:
        if legacy:
            coords = point
        else:
            coords = [point.get('x'), point.get('y'), point.get('t')] if isinstance(point, dict) else None
        if not isinstance(coords, list) or len(coords) != 3 or not all(_finite(item) for item in coords):
            raise _bad('Punctele trebuie să aibă coordonate și timestamp în milisecunde.')
        x, y, t = coords
        if abs(x) > 1e6 or abs(y) > 1e6 or t < last_time or t > 180000:
            raise _bad('Coordonatele sau timestampurile sunt în afara intervalului acceptat.')
        last_time = t
        if first is None:
            first = (x, y)
        moved = moved or x != first[0] or y != first[1]
        if legacy:
            clean_points.append(coords)
            continue
        clean = {'x': x, 'y': y, 't': t}
        for key in ('pressure', 'width', 'height', 'tiltX', 'tiltY'):
            if _finite(point.get(key)):
                clean[key] = point[key]
        if point.get('type') in ('pointerdown', 'pointermove', 'pointerup'):
            clean['type'] = point['type']
        clean_points.append(clean)
    if not moved:
        raise _bad('Traseul trebuie să conțină mișcare.')

    attempt = {'points': clean_points, 'pointerType': _label(raw.get('pointerType'), 'unknown'), 'trusted': raw.get('trusted') is True}
    if _finite(raw.get('reactionTime')) and raw['reactionTime'] >= 0:
        attempt['reactionTime'] = raw['reactionTime']
    if not legacy:
        attempt['duration'] = last_time - clean_points[0]['t']
    return {**attempt, **_read_extras(raw, len(clean_points))}


def _start_point() -> list:
    """Punctul de start, ca fractiune din latimea si inaltimea panzei.
    Spre mijloc, ca desenul sa aiba loc in orice directie."""
    return [(35 + secrets.randbelow(31)) / 100, (35 + secrets.randbelow(31)) / 100]


def _measured(analysis):
    """Ce a masurat motorul de analiza intr-o runda, pentru radiografia din demo."""
    if analysis is None:
        return None
    metrics = analysis['metrics']
    spatial = _dict(metrics.get('spatial'))
    view = {'comparison': spatial.get('memory')}
    extras = [
        ('ideals', spatial.get('ideals')),
        ('speedVariability', spatial.get('speed_variability')),
        ('samplingGap', metrics.get('sampling_gap')),
    ]
    view.update(_defined(extras))
    view['compatibility'] = analysis.get('score') if analysis.get('calibrated') else None
    view.update(_defined([('alignedRmse', _dict(metrics.get('pair')).get('aligned_rmse'))]))
    return view


class EcouProbe:
    id = 'ecou'
    title = 'Ecou'
    description = 'Desenezi două figuri, pe fiecare de două ori: întâi cum îți vine, apoi din memorie, cât mai fidel.'
    needs_device = False
    max_attempts = 5
    ttl_ms = 3 * 60_000

    def start(self, ctx) -> dict:
        left = list(SHAPES)
        shapes = [left.pop(secrets.randbelow(len(left))) for _ in range(ROUNDS)]
        starts = []
        while len(starts) < ROUNDS:
            following = _start_point()
            # fiecare figura porneste din alt loc: cursorul trebuie dus pana acolo
            if all(math.hypot(following[0] - x, following[1] - y) >= START_GAP for x, y in starts):
                starts.append(following)
        ctx.secret['challenge'] = {'rounds': [{'shape': shape['id'], 'start': start} for shape, start in zip(shapes, starts)]}
        ctx.secret['issued_at'] = ctx.now()
        return {
            'rounds': [{'shape': shape['id'], 'prompt': shape['prompt'], 'start': start} for shape, start in zip(shapes, starts)],
            'attempts': ATTEMPTS,
        }

    async def submit(self, ctx, payload) -> dict:
        payload = _dict(payload)
        sent = payload.get('attempts')
        if not isinstance(sent, list) or len(sent) != TOTAL:
            raise _bad(f'Trimite {{ attempts }} cu {TOTAL} desene: {ROUNDS} figuri, fiecare de {ATTEMPTS} ori.')
        attempts = [_read_attempt(raw) for raw in sent]
        challenge = ctx.secret['challenge']
        rounds = challenge['rounds']

        # La strans date (ECOU_COLLECT=1), cine tine serverul spune cine deseneaza.
        collecting = os.environ.get('ECOU_COLLECT') == '1'
        record = {
            'id': str(uuid.uuid4()),
            'kind': 'test' if payload.get('kind') == 'test' else (collecting and _label(payload.get('kind'))) or 'unlabeled',
        }
        if collecting and _label(payload.get('participantId')):
            record['participantId'] = _label(payload.get('participantId'))
        record.update({
            'device': _label(payload.get('device'), 'unknown'),
            'challenge': challenge,
            'attempts': attempts,
            **_read_context(payload),
            # ceasul serverului: timpii spusi de pagina trebuie sa incapa aici
            'elapsedMs': ctx.now() - ctx.secret['issued_at'],
            'claimedMs': sum(_time_of(attempt['points'][-1]) - _time_of(attempt['points'][0]) for attempt in attempts),
            'createdAt': iso_now(),
        })

        # Motorul de analiza compara doua desene ale aceleiasi figuri: primeste cate o runda.
        async def analyzed(index: int, asked: dict):
            try:
                return await analyze_ecou({**record, 'challenge': asked, 'attempts': attempts[index * ATTEMPTS:(index + 1) * ATTEMPTS]})
            except Exception as error:
                failure = RuntimeError('Motorul Ecou nu a putut analiza traseele.')
                failure.__cause__ = error
                ctx.log(failure)
                return None

        analyses = await asyncio.gather(*(analyzed(index, asked) for index, asked in enumerate(rounds)))

        # Un desen vazut deja in alta sesiune e o inregistrare redata, nu un om.
        memory = ctx.memory.setdefault('replays', ReplayMemory())
        matches = [memory.match(attempt['points']) for attempt in attempts]
        replay = 'same' if 'same' in matches else 'near' if 'near' in matches else None

        # Verdictul: regulile din ecou_verdict.py, pe toate desenele la un loc. Motorul de
        # analiza, cand are o referinta validata, poate doar sa retraga un "human": pentru
        # "human" trebuie sa fie de acord amandoua.
        # Regulile ruleaza pe alt fir, ca serverul sa raspunda si altora intre timp.
        judged = await asyncio.get_running_loop().run_in_executor(None, judge, {**record, 'replay': replay})
        doubted = judged['verdict'] == 'human' and any(
            analysis is not None and analysis.get('calibrated') and analysis.get('verdict') != 'human' for analysis in analyses
        )
        verdict = 'unclear' if doubted else judged['verdict']

        await ctx.save({**record, 'replay': replay, 'verdict': verdict, 'score': judged['score'], 'checks': judged['checks'], 'analyses': list(analyses)})
        # tinut minte abia dupa salvare: un raspuns retrimis dupa o eroare nu e o redare
        for attempt in attempts:
            memory.remember(attempt['points'])
        note = 'Desenele au fost analizate.' if judged['respected'] else 'Cel puțin un desen nu seamănă cu figura cerută.'
        return {
            'preview': {
                'verdict': verdict,
                'checks': [
                    {key: check[key] for key in ('id', 'label', 'state', 'attempt', 'round') if key in check}
                    for check in judged['checks']
                ],
                # ce a masurat motorul de analiza, pe runde
                'rounds': [_measured(analysis) for analysis in analyses],
            },
            # fara scor si fara verificari aici: raspunsul ajunge la oricine, iar ele i-ar
            # spune unui imitator ce sa repare
            'result': {'verdict': verdict, 'details': {'note': note}},
        }


probe = EcouProbe()
