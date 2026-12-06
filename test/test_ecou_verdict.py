import copy
import json
import math
from decimal import ROUND_HALF_UP, Decimal

from harness import FIXTURES, human_session
from server.ecou_replay import ReplayMemory
from server.ecou_verdict import _grade, judge
from server.shared import to_json


def human(shapes=('circle', 'star')) -> dict:
    """Sesiunea salvata de server pentru desenele unui om adevarat: doua figuri, patru desene."""
    session = human_session(None, list(shapes))
    payload = session['payload']
    claimed = sum(attempt['points'][-1]['t'] - attempt['points'][0]['t'] for attempt in payload['attempts'])
    return copy.deepcopy({**payload, 'challenge': {'rounds': session['rounds']}, 'replay': None,
                          'elapsedMs': session['elapsedMs'], 'claimedMs': claimed})


def saved(name: str) -> dict:
    return {**json.loads((FIXTURES / f'ecou-{name}.json').read_text(encoding='utf-8')), 'replay': None}


def failed(outcome: dict) -> list:
    return [check['id'] for check in outcome['checks'] if check['state'] == 'bot']


def states(outcome: dict, check_id: str) -> list:
    return [check['state'] for check in outcome['checks'] if check['id'] == check_id]


def fixed(value: float, digits: int) -> float:
    """Rotunjire la `digits` zecimale, ca toFixed din JavaScript."""
    return float(Decimal(value).quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP))


def noise(seed: int = 7):
    """Zgomot determinist, ca testele sa dea mereu acelasi rezultat."""
    state = [seed]

    def uniform():
        state[0] = (state[0] * 1664525 + 1013904223) % 4294967296
        return state[0] / 4294967296

    def gauss():
        spread = math.sqrt(-2 * math.log(uniform() + 1e-12))
        return spread * math.cos(2 * math.pi * uniform())

    return gauss


BOARD = [500, 300, 480, 300]


def drawn(path, duration=1800, origin=0, reaction=1200, warp=lambda u: u, wobble=lambda: 0) -> dict:
    """Un desen calculat, trimis cu toate campurile unei pagini reale: un punct la 8.3 ms,
    cursor adus pana la punct, timp de reactie omenesc. `path(u)` da punctul la u din [0, 1]."""
    times = []
    time = 0
    while time < duration:
        times.append(fixed(time, 1))
        time += 8.3 + (0.1 if len(times) % 3 == 0 else 0)
    points = []
    for index, t in enumerate(times):
        x, y = path(warp(t / duration))
        last = index == len(times) - 1
        px = fixed(x + wobble(), 3)
        py = fixed(y + wobble(), 3)
        points.append({
            'x': px, 'y': py, 't': t,
            'type': 'pointerdown' if index == 0 else 'pointerup' if last else 'pointermove',
            'pressure': 0 if last else 0.5, 'width': 1, 'height': 1, 'tiltX': 0, 'tiltY': 0,
        })
    first = points[0]
    return {
        'points': points, 'pointerType': 'mouse', 'trusted': True, 'reactionTime': reaction, 'duration': times[-1], 'mode': 'hold',
        'channels': {
            'raw': times,
            'arrival': [fixed(t + 4 + (index % 5), 1) for index, t in enumerate(times)],
            'buttons': [0 if index == len(times) - 1 else 1 for index in range(len(times))],
        },
        'board': BOARD, 'dot': path(0),
        'times': {'ready': origin, 'down': origin + reaction, 'up': origin + reaction + times[-1]},
        'approach': [[first['x'] - 3 * (39 - index), first['y'] + 2 * (39 - index), -(39 - index) * 8.3 - 150, 0] for index in range(40)],
        'approachType': 'mouse', 'misses': [], 'discarded': {'cancel': 0, 'short': 0}, 'extraPointers': 0,
    }


def machine(figures, styles=()) -> dict:
    """O sesiune de patru desene calculate: `figures` sunt doua (shape, path), iar
    `styles[i]` spune cum e trasat desenul i."""
    env = human()['env']
    attempts = []
    origin = 0
    for index in range(4):
        path = figures[index // 2][1]
        # pauze si durate diferite, ca un program care se fereste de repetare
        options = {'origin': origin, 'reaction': [2600, 900, 3100, 700][index], 'duration': [1800, 1650, 2100, 1900][index]}
        if index < len(styles):
            options.update(styles[index])
        attempt = drawn(path, **options)
        attempts.append(attempt)
        origin = attempt['times']['up'] + 20
    return {
        'v': 2, 'env': env, 'attempts': attempts, 'replay': None,
        'challenge': {'rounds': [{'shape': shape, 'start': [path(0)[0] / BOARD[2], path(0)[1] / BOARD[3]]} for shape, path in figures]},
        'elapsedMs': origin + 300, 'claimedMs': sum(attempt['duration'] for attempt in attempts),
    }


def circle_path(radius=60, center=(160, 150)):
    x, y = center
    return lambda u: [x - radius + radius * math.cos(2 * math.pi * u), y + radius * math.sin(2 * math.pi * u)]


def star_path(u):
    """O stea din cinci linii drepte."""
    def corner(k):
        angle = -math.pi / 2 + k * 4 * math.pi / 5
        return [260 + 70 * math.cos(angle), 170 + 70 * math.sin(angle)]

    at = min(4.9999, u * 5)
    start, end = corner(math.floor(at)), corner(math.floor(at) + 1)
    part = at - math.floor(at)
    return [start[0] + part * (end[0] - start[0]), start[1] + part * (end[1] - start[1])]


FIGURES = [('circle', circle_path()), ('star', star_path)]


def ease(u):
    return u * u * (3 - 2 * u)


def every(**style) -> list:
    return [style, style, style, style]


def walked_along(points) -> list:
    """Drumul parcurs pana la fiecare punct."""
    walked = [0]
    for i in range(1, len(points)):
        walked.append(walked[i - 1] + math.hypot(points[i]['x'] - points[i - 1]['x'], points[i]['y'] - points[i - 1]['y']))
    return walked


def test_om_adevarat():
    """verdict: patru desene ale unui om adevărat sunt „human”, în orice ordine a figurilor"""
    for shapes in (('circle', 'star'), ('star', 'circle')):
        outcome = judge(human(shapes))
        assert outcome['verdict'] == 'human', f'{shapes}: {failed(outcome)}'
        assert failed(outcome) == []
        # fiecare desen si fiecare figura au verificarile lor
        assert [check['attempt'] for check in outcome['checks'] if check['id'] == 'speed'] == [0, 1, 2, 3]
        assert [check['round'] for check in outcome['checks'] if check['id'] == 'echo'] == [0, 1]


def test_fara_datele_de_urmarire():
    """verdict: o înregistrare fără datele de urmărire nu ajunge la „human”"""
    record = human()
    for attempt in record['attempts']:
        del attempt['channels']
    assert judge(record)['verdict'] == 'unclear'


def test_cine_repeta_prost_ramane_om():
    """verdict: cine repetă prost figura rămâne om"""
    # a doua oara deseneaza figura ceruta, dar in oglinda: nu seamana cu prima si totusi
    # nu e semn de program
    record = human()
    for index in (1, 3):
        middle = record['attempts'][index]['points'][0]['x']
        for point in record['attempts'][index]['points']:
            point['x'] = 2 * middle - point['x']
    outcome = judge(record)
    assert states(outcome, 'echo') == ['none', 'none']
    assert states(outcome, 'figure') == ['human'] * 4
    assert outcome['verdict'] == 'human'


def test_imposibilitatile_dau_singure_bot():
    """verdict: imposibilitățile dau singure „bot”, în oricare dintre desene"""
    def replayed_third(record):
        # al treilea desen e primul, redat peste alta figura: aceleasi momente, alta forma
        wobble = noise()
        first, third = record['attempts'][0], record['attempts'][2]
        dx, dy = third['dot'][0] - first['dot'][0], third['dot'][1] - first['dot'][1]
        points = []
        for point in first['points']:
            x = point['x'] + dx + wobble()
            y = point['y'] + dy + wobble()
            points.append({**point, 'x': x, 'y': y})
        record['attempts'][2] = {**copy.deepcopy(first), 'dot': third['dot'], 'points': points}

    cases = {
        'trusted': lambda record: record['attempts'][3].update(trusted=False),
        'automation': lambda record: record['env'].update(webdriver=True),
        'touch': lambda record: record['attempts'][2].update(pointerType='touch'),
        'clock': lambda record: record.update(elapsedMs=1000),
        'replay': lambda record: record.update(replay='same'),
        'timestamps': replayed_third,
    }
    for check_id, change in cases.items():
        record = human()
        change(record)
        outcome = judge(record)
        assert outcome['verdict'] == 'bot', check_id
        assert any(check['id'] == check_id and check.get('decisive') for check in outcome['checks']), check_id

    # redat mai repede si deformat lin: tot aceleasi momente, doar stranse
    record = human()
    second = copy.deepcopy(record['attempts'][0])
    for index, point in enumerate(second['points']):
        point['x'] += 6 * math.sin(index / 20)
        point['t'] = fixed(point['t'] * 0.8, 1)
    second['channels']['raw'] = [fixed(time * 0.8, 1) for time in second['channels']['raw']]
    second['channels']['arrival'] = [fixed(time * 0.8, 1) for time in second['channels']['arrival']]
    record['attempts'][1] = second
    assert any(check['id'] == 'timestamps' and check.get('decisive') for check in judge(record)['checks'])


def test_desenele_calculate_sunt_bot():
    """verdict: desenele calculate sunt „bot”, chiar cu greșeli adăugate"""
    # figurile perfecte, cu viteza egala
    perfect = judge(machine(FIGURES))
    assert perfect['verdict'] == 'bot'
    for check_id in ('speed', 'ideal', 'accuracy', 'corners', 'press', 'rest'):
        assert check_id in failed(perfect), check_id

    # "greseli" adaugate ca zgomot: linia sare inainte si inapoi, cum o mana nu poate
    wobble = noise()
    noisy = judge(machine(FIGURES, every(wobble=lambda: 1.5 * wobble())))
    assert noisy['verdict'] == 'bot'
    assert 'jitter' in failed(noisy)

    # pornire si oprire line, dar colturile stelei sunt trecute cu viteza din jur
    eased = judge(machine(FIGURES, every(warp=ease)))
    assert eased['verdict'] == 'bot'
    assert 'corners' in failed(eased)

    # cursorul apare direct pe punct si porneste fara timp de gandire
    teleported = machine(FIGURES, every(warp=ease, reaction=40))
    for attempt in teleported['attempts']:
        attempt['approach'] = []
    outcome = judge(teleported)
    assert outcome['verdict'] == 'bot'
    for check_id in ('travel', 'reaction'):
        assert check_id in failed(outcome), check_id


def test_aceeasi_pauza_si_aceeasi_durata():
    """verdict: aceeași pauză și aceeași durată la toate desenele e semn de program"""
    same = judge(machine(FIGURES, every(warp=ease, reaction=1200, duration=1800)))
    assert 'variety' in failed(same)
    # desenele unui om nu au cum: pauzele difera mult intre figura noua si repetare
    assert states(judge(human()), 'variety') == ['human']


def test_figura_din_manual():
    """verdict: figura „din manual” e semn de program; un singur desen reușit, nu"""
    # desenele unui om stau departe de figura ideala, fiecare in parte si toate la un loc
    real = judge(human())
    assert states(real, 'ideal') == ['human'] * 4
    assert states(real, 'accuracy') == ['human']

    # figuri calculate, usor deformate si trasate cu viteza schimbatoare: tot prea exacte
    def bend(path):
        def bent(u):
            x, y = path(u)
            return [x + 2 * math.sin(5 * u), y + 2 * math.cos(3 * u) - 2]
        return bent

    figures = [(shape, bend(path)) for shape, path in FIGURES]
    traced = judge(machine(figures, every(warp=ease)))
    assert failed(traced).count('ideal') == 4
    assert 'accuracy' in failed(traced)
    assert traced['verdict'] == 'bot'

    # omului ii iese o data un cerc ca la carte, cu miscarea lui: indiciu slab, ramane om
    lucky = human()
    points = lucky['attempts'][0]['points']
    start = dict(points[0])
    walked = walked_along(points)
    radius = walked[-1] / (2 * math.pi)
    # acelasi drum parcurs in acelasi timp, dar pe un cerc exact, pornind din acelasi loc
    for point, length in zip(points, walked):
        angle = 2 * math.pi * length / walked[-1]
        point['x'] = start['x'] + radius - radius * math.cos(angle)
        point['y'] = start['y'] + radius * math.sin(angle)
    outcome = judge(lucky)
    assert failed(outcome) == ['ideal']
    assert outcome['verdict'] == 'human'


def test_desenul_trebuie_sa_fie_figura_ceruta():
    """verdict: desenul trebuie să fie figura cerută"""
    # oricare doua figuri, desenate de un om: recunoscute toate
    for shapes in (('circle', 'star'), ('heart', 'circle'), ('star', 'heart')):
        outcome = judge(human(shapes))
        assert states(outcome, 'figure') == ['human'] * 4, shapes
        assert outcome['verdict'] == 'human', shapes

    # un om care a desenat intentionat altceva: o bucla si o linie in loc de inima, cercuri
    # in loc de stea. Miscarea e omeneasca, dar proba nu e facuta.
    careless = judge(saved('wrong-figures'))
    assert states(careless, 'figure') == ['wrong'] * 4
    assert failed(careless) == []
    assert careless['respected'] is False
    assert careless['verdict'] == 'unclear'

    # figurile cerute, dar pe dos: steaua unde s-a cerut cerc si invers
    swapped = human()
    swapped['challenge']['rounds'].reverse()
    for index, asked in enumerate(swapped['challenge']['rounds']):
        asked['start'] = human()['challenge']['rounds'][index]['start']
    assert states(judge(swapped), 'figure') == ['wrong'] * 4
    assert judge(swapped)['verdict'] == 'unclear'

    # aceeasi miscare, dar pe alt traseu decat figura ceruta
    def square(u):
        side = min(3, math.floor(u * 4))
        part = u * 4 - side
        return [value * 120 for value in ([part, 0], [1, part], [1 - part, 1], [0, 1 - part])[side]]

    def triangle(u):
        side = min(2, math.floor(u * 3))
        part = u * 3 - side
        corners = [[0, 0], [120, 0], [60, 100], [0, 0]]
        return [corners[side][axis] + part * (corners[side + 1][axis] - corners[side][axis]) for axis in (0, 1)]

    routes = {
        'line': lambda u: [u * 180, u * 30],
        'zigzag': lambda u: [u * 180, 60 * abs(((u * 6) % 2) - 1)],
        'two loops': lambda u: [60 - 60 * math.cos(4 * math.pi * u), 60 * math.sin(4 * math.pi * u)],
        'spiral': lambda u: [(1 - u) * 80 * math.cos(6 * math.pi * u) - 80, (1 - u) * 80 * math.sin(6 * math.pi * u)],
        'square': square,
        # colturi fara lobi rotunzi: nu sunt inimi
        'V': lambda u: [u * 120, 160 * abs(u - 0.5)],
        'triangle': triangle,
    }

    def redrawn(session, index, route):
        points = session['attempts'][index]['points']
        start = [points[0]['x'], points[0]['y']]
        walked = walked_along(points)
        for point, length in zip(points, walked):
            x, y = route(length / walked[-1])
            point['x'] = start[0] + x - route(0)[0]
            point['y'] = start[1] + y - route(0)[1]

    for shapes in (('circle', 'star'), ('circle', 'heart')):
        for name, route in routes.items():
            # un singur desen gresit din patru se iarta: o mana mai scapa un desen
            once = human(shapes)
            redrawn(once, 2, route)
            outcome = judge(once)
            assert states(outcome, 'figure') == ['human', 'human', 'wrong', 'human'], (shapes, name)
            assert outcome['respected'] is True, (shapes, name)
            # liniile trase cu rigla sunt prinse de alte verificari; cele curbe nu
            if name in ('two loops', 'spiral'):
                assert outcome['verdict'] == 'human', (shapes, name)

            # doua nu: altfel ar trece si cine deseneaza la intamplare
            twice = human(shapes)
            redrawn(twice, 2, route)
            redrawn(twice, 3, route)
            outcome = judge(twice)
            assert states(outcome, 'figure') == ['human', 'human', 'wrong', 'wrong'], (shapes, name)
            assert outcome['respected'] is False, (shapes, name)
            assert outcome['verdict'] != 'human', (shapes, name)


def test_figura_pe_aproape():
    """verdict: figura cerută poate fi „pe aproape”; doar ce nu e figura e greșit"""
    circle = {'circle': 0.10, 'heart': 0.20, 'star': 0.30, 'corners': 0, 'points': 0, 'round': 360, 'stretch': 1.2}
    heart = {'circle': 0.40, 'heart': 0.25, 'star': 0.45, 'corners': 2, 'points': 1, 'round': 400, 'stretch': 1.3}
    star = {'circle': 0.90, 'heart': 0.85, 'star': 0.40, 'corners': 4, 'points': 4, 'round': 80, 'stretch': 1.2}
    assert _grade(circle, 'circle')['state'] == 'human'
    assert _grade(heart, 'heart')['state'] == 'human'
    assert _grade(star, 'star')['state'] == 'human'
    assert [_grade(seen, shape)['state'] for seen, shape in ((circle, 'heart'), (circle, 'star'), (heart, 'circle'),
                                                             (heart, 'star'), (star, 'circle'), (star, 'heart'))] == ['wrong'] * 6

    # un cerc lasat deschis seamana aproape la fel de bine cu o inima, dar fara colt nu poate
    # fi inima: ramane sigur cerc
    assert _grade({**circle, 'circle': 0.12, 'heart': 0.13}, 'circle')['state'] == 'human'
    # cu un colt ar putea fi oricare dintre ele: pe aproape, la amandoua
    hooked = {**circle, 'circle': 0.12, 'heart': 0.13, 'corners': 1}
    assert _grade(hooked, 'circle')['state'] == 'none'
    assert _grade(hooked, 'heart')['state'] == 'none'
    # alta figura i se potriveste clar mai bine: gresit
    assert _grade({**hooked, 'circle': 0.08, 'heart': 0.16}, 'heart')['state'] == 'wrong'

    # putin peste limita: pe aproape; mult peste: gresit
    assert _grade({**star, 'star': 0.70}, 'star')['state'] == 'none'
    assert _grade({**star, 'star': 0.80}, 'star')['state'] == 'wrong'
    # ce face figura sa fie ea nu se negociaza: varfurile stelei, lobii inimii, rotundul cercului
    assert _grade({**star, 'points': 2}, 'star')['state'] == 'wrong'
    assert _grade({**heart, 'round': 90}, 'heart')['state'] == 'wrong'
    assert _grade({**heart, 'corners': 0}, 'heart')['state'] == 'wrong'
    assert _grade({**circle, 'round': 170}, 'circle')['state'] == 'wrong'
    assert _grade({**circle, 'stretch': 6}, 'circle')['state'] == 'wrong'

    # sesiune reala respinsa candva pentru un cerc lasat deschis
    outcome = judge(saved('open-circle'))
    assert states(outcome, 'figure') == ['human'] * 4
    assert outcome['verdict'] == 'human'


def test_punctele_de_pornire():
    """verdict: desenele trebuie să pornească din punctele alese de server"""
    # desene facute pentru alta proba: figura a doua porneste din alt loc decat s-a cerut
    record = human()
    record['challenge']['rounds'][1]['start'] = [0.9, 0.9]
    outcome = judge(record)
    assert states(outcome, 'start') == ['human', 'human', 'bot', 'bot']
    assert outcome['verdict'] != 'human'


def test_o_abatere_la_un_singur_desen():
    """verdict: o abatere la un singur desen e indiciu slab; la toate, nu mai e „human”"""
    def clockwork(attempt):
        """Un dispozitiv care ar trimite puncte la intervale perfect egale."""
        raw, arrival = attempt['channels']['raw'], attempt['channels']['arrival']
        attempt['channels']['arrival'] = [index * 8.5 + (arrival[index] - raw[index]) for index in range(len(raw))]
        attempt['channels']['raw'] = [index * 8.5 for index in range(len(raw))]

    once = human()
    clockwork(once['attempts'][2])
    assert failed(judge(once)) == ['device']
    assert judge(once)['verdict'] == 'human'

    # aceeasi ciudatenie la toate desenele conteaza o singura data: nu ajunge singura la "bot"
    always = human()
    for attempt in always['attempts']:
        clockwork(attempt)
    outcome = judge(always)
    assert failed(outcome) == ['device'] * 4
    assert outcome['verdict'] == 'unclear'


def test_memoria_desenelor():
    """memoria desenelor: recunoaște un desen mutat, mărit, rotit sau întors în oglindă"""
    attempts = human()['attempts']
    memory = ReplayMemory()
    assert memory.match(attempts[0]['points']) is None
    memory.remember(attempts[0]['points'])

    cos, sin = math.cos(0.7), math.sin(0.7)
    turned = [{**point, 'x': 30 + 2 * (point['x'] * cos - point['y'] * sin), 'y': 5 + 2 * (point['x'] * sin + point['y'] * cos)}
              for point in attempts[0]['points']]
    mirrored = [{**point, 'x': 400 - point['x']} for point in attempts[0]['points']]
    assert memory.match(turned) == 'same'
    assert memory.match(mirrored) == 'same'
    # alt desen al aceluiasi om, la aceeasi figura: nu e o redare
    assert memory.match(attempts[1]['points']) is None
    assert memory.match(attempts[2]['points']) is None


def test_sesiunea_automata():
    """verdict: sesiunea automată care a trecut cândva drept om e acum „bot”"""
    # o sesiune reala, condusa de un program prin browser, cu evenimente de incredere;
    # inainte de verificarea figurii ideale primise "human"
    outcome = judge(saved('automated'))
    assert outcome['verdict'] == 'bot'
    assert failed(outcome).count('ideal') == 4
    assert 'accuracy' in failed(outcome)


def test_desene_ciudate_primesc_verdict_nu_eroare():
    """verdict: un desen ciudat (coloane cu goluri, puncte pe loc, durată zero) primește un verdict, nu o eroare"""
    def gaps(record):
        for attempt in record['attempts']:
            attempt['channels']['raw'] = [None if index % 7 == 3 else time for index, time in enumerate(attempt['channels']['raw'])]
            attempt['channels']['buttons'] = [None if index % 4 == 0 else value for index, value in enumerate(attempt['channels']['buttons'])]

    def frozen(record):
        first = record['attempts'][1]['points'][0]
        for point in record['attempts'][1]['points']:
            point['x'], point['y'] = first['x'], first['y']

    def instant(record):
        for point in record['attempts'][2]['points']:
            point['t'] = 0

    def endless(record):
        # un traseu de milioane de pixeli: nu e parcurs pas cu pas
        for index, point in enumerate(record['attempts'][0]['points']):
            point['x'] = 900_000 if index % 2 else -900_000

    def bare(record):
        record.pop('env')
        record.pop('challenge')
        record['attempts'] = [{'points': attempt['points'][:9]} for attempt in record['attempts']]

    verdicts = {}
    for change in (gaps, frozen, instant, endless, bare):
        record = human()
        change(record)
        outcome = judge(record)
        verdicts[change.__name__] = outcome['verdict']
        assert outcome['verdict'] in ('human', 'unclear', 'bot'), change.__name__
        json.loads(to_json(outcome['checks']))  # se poate salva ca JSON curat
        if change is endless:
            assert [check['state'] for check in outcome['checks'] if check['id'] == 'corners'][0] == 'none'
    # fara datele de urmarire sau cu un traseu imposibil nu se ajunge la "human"
    assert verdicts['bare'] != 'human'
    assert verdicts['endless'] != 'human'
