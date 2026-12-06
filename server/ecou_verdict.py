"""Verdictul Ecou din ce a inregistrat pagina. Nu intreaba "e imperfect?", fiindca un
program isi poate adauga greseli. Intreaba daca desenul arata ca miscarea unei maini
si daca semnalele se potrivesc intre ele.

Fiecare verificare spune 'human', 'bot' sau 'none' (nu se poate pronunta: semnalul
lipseste sau nu e destul). Ce lipseste nu e pedepsit.
Proba are mai multe runde: in fiecare, aceeasi figura desenata de doua ori. Verdictul
se da pe toate desenele la un loc.
  - o imposibilitate (decisive) da singura "bot"
  - indiciile de program se aduna; de la BOT_WEIGHT in sus e "bot". Aceeasi verificare
    picata la mai multe desene conteaza o data: o ciudatenie a dispozitivului apare in
    toate si nu trebuie sa ajunga singura la "bot". Picata la un singur desen din trei
    sau mai multe e un indiciu slab: un program greseste la fel de fiecare data, o mana nu
  - "human" cere o inregistrare completa, cel mult un indiciu slab si destule
    verificari trecute
  - desenele trebuie sa fie figurile cerute, macar pe aproape ('wrong' = nu e figura
    ceruta). Un desen gresit nu e semn de program, dar cu mai mult de unul proba nu e
    trecuta: altfel ar trece oricine deseneaza la intamplare
  - restul e "unclear"
Pragurile vin din desene reale facute pe trackpad si din imitatorii din teste; cu mai
multe desene, de pe mai multe dispozitive, trebuie masurate din nou.

Calculele urmeaza regulile numerelor din JavaScript (impartirea la zero da infinit sau
NaN, o valoare lipsa dintr-o coloana e 0), ca un desen ciudat sa primeasca un verdict,
nu o eroare.
"""

from __future__ import annotations

import math

from .ecou_ideal import distance_from_ideal, resemblance
from .ecou_replay import difference, signature

BOT_WEIGHT = 3
# cata parte din verificari trebuie trecuta; restul pot lipsi (degetul nu are cursor)
HUMAN_SHARE = 0.6
CLOCK_SLACK_MS = 250
PER_ROUND = 2
# Sub aceasta distanta de figura ideala, desenul e prea exact pentru o mana. Desenele
# reale masurate stau la cel putin 0.06 (cerc) si 0.10 (inima, stea).
IDEAL_LIMIT = {'circle': 0.04, 'heart': 0.08, 'star': 0.08}
# Ce inseamna ca desenul e figura ceruta: cat de mult poate sa se abata de la ea (limit),
# cate colturi ascutite are (corners), cate grade coteste lin (round) si cate varfuri
# intoarse in aceeasi parte are (points). Un cerc e rotund si fara colturi; o inima are
# lobi rotunzi si cel putin un colt; o stea are cel putin trei varfuri, toate intoarse la fel.
# Desenele reale masurate: abatere pana la 0.12 (cerc), 0.37 (inima), 0.62 (stea);
# colturi 0 (cerc), 1-3 (inima), 3-5 (stea); cotit lin peste 330 (cerc) si 280 (inima).
FIGURE = {
    'circle': {'limit': 0.18, 'corners': (0, 1), 'round': 240, 'points': 0},
    'heart': {'limit': 0.48, 'corners': (1, math.inf), 'round': 200, 'points': 0},
    'star': {'limit': 0.65, 'corners': (3, math.inf), 'round': 0, 'points': 3},
}
# Desenul e sigur figura ceruta daca seamana cu ea mai bine decat cu oricare alta figura
# care ar putea fi, cu atata avans. Cu avans mai mic, sau cu abaterea putin peste limita
# (FIGURE_SLACK), e "pe aproape": nu e socotit gresit, dar nici trecut.
FIGURE_LEAD = 1.15
FIGURE_SLACK = 1.1
FIGURE_STRETCH = 4
# Atatea desene gresite se iarta, daca sunt cel putin FORGIVEN_FROM desene: o mana mai
# scapa un desen, dar o proba facuta din figuri la intamplare nu trece.
FORGIVEN = 1
FORGIVEN_FROM = 3
GRID_MS = 16
# Un traseu mai lung de atat nu e un desen facut pe ecran; verificarea colturilor,
# care il parcurge pas cu pas, nu il mai judeca.
MAX_PATH_PX = 40_000

NAN = math.nan
INF = math.inf


# ── Numere, ca in JavaScript ─────────────────────────────────────────────────

def _is_number(value) -> bool:
    """Number.isFinite: un numar adevarat, nu text, nu None, nu infinit."""
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _is_whole(value) -> bool:
    """Number.isInteger."""
    return _is_number(value) and float(value).is_integer()


def _n(value):
    """O valoare lipsa dintr-o coloana intra in calcule ca 0."""
    return 0 if value is None else value


def _div(a, b):
    try:
        return a / b
    except ZeroDivisionError:
        if a != a or a == 0:
            return NAN
        return INF if (a > 0) == (math.copysign(1, b) > 0) else -INF


def _round(value) -> int:
    """Math.round: jumatatile merg in sus."""
    return math.floor(value + 0.5)


def _max(values):
    values = list(values)
    if any(value != value for value in values):
        return NAN
    return max(values) if values else -INF


def _min(values):
    values = list(values)
    if any(value != value for value in values):
        return NAN
    return min(values) if values else INF


def _mean(values):
    return _div(sum(values), len(values))


def _deviation(values):
    center = _mean(values)
    return math.sqrt(_mean([(value - center) ** 2 for value in values]))


def _median(values):
    ordered = sorted(values)
    return ordered[len(ordered) // 2] if ordered else NAN


def _human(value):
    return {'state': 'human', 'value': value}


def _none(value=None):
    return {'state': 'none', 'value': value}


def _bot(value, weight=1):
    return {'state': 'bot', 'value': value, 'weight': weight}


def _decisive(value):
    return {'state': 'bot', 'value': value, 'weight': BOT_WEIGHT, 'decisive': True}


def _wrong(value):
    """Nu e semn de program, dar nici proba facuta: cu el verdictul nu poate fi "human"."""
    return {'state': 'wrong', 'value': value}


def _track(attempt):
    """Punctele unei incercari ca [x, y, t], oricare ar fi formatul primit."""
    return [point if isinstance(point, (list, tuple)) else [point['x'], point['y'], point['t']] for point in attempt['points']]


def _column(attempt, name):
    channels = attempt.get('channels')
    column = channels.get(name) if isinstance(channels, dict) else None
    return column if isinstance(column, list) else None


def _motion(points):
    """Viteza de-a lungul desenului, la pasi egali de timp, usor netezita."""
    duration = points[-1][2] - points[0][2]
    count = math.floor(duration / GRID_MS) + 1
    if count < 12:
        return None
    xs = []
    ys = []
    j = 0
    for i in range(count):
        time = points[0][2] + i * GRID_MS
        while j < len(points) - 2 and points[j + 1][2] < time:
            j += 1
        span = points[j + 1][2] - points[j][2]
        part = min(1, max(0, (time - points[j][2]) / span)) if span > 0 else 0
        xs.append(points[j][0] + part * (points[j + 1][0] - points[j][0]))
        ys.append(points[j][1] + part * (points[j + 1][1] - points[j][1]))
    # viteza e drumul parcurs, nu deplasarea: la un colt drumul nu se scurteaza
    speed = []
    for i in range(1, count - 1):
        speed.append((math.hypot(xs[i + 1] - xs[i], ys[i + 1] - ys[i]) + math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1])) / 2)
    return [_mean(speed[max(0, i - 2):i + 3]) for i in range(len(speed))]


# ── Verificarile unei incercari ──────────────────────────────────────────────

def _speed_varies(speed):
    """Mana porneste din loc, incetineste in curbe si se opreste; un program merge egal."""
    if speed is None:
        return _none()
    variation = _div(_deviation(speed), _mean(speed))
    if variation < 0.15:
        return _bot(variation, 2)
    return _human(variation) if variation >= 0.3 else _none(variation)


def _starts_and_ends_slow(speed):
    """Inceputul si sfarsitul desenului sunt mai lente decat mijlocul."""
    if speed is None or len(speed) < 20:
        return _none()
    edge = max(2, math.floor(len(speed) * 0.06))
    ratio = _div(_mean(speed[:edge] + speed[-edge:]), _median(speed))
    if ratio > 0.9:
        return _bot(ratio)
    return _human(ratio) if ratio < 0.7 else _none(ratio)


def _by_distance(points, step):
    """Traseul la pasi egali de `step` px, cu momentul fiecarui pas."""
    path = [points[0]]
    walked = 0.0
    following = step
    for i in range(1, len(points)):
        ax, ay, at = points[i - 1][0], points[i - 1][1], points[i - 1][2]
        bx, by, bt = points[i][0], points[i][1], points[i][2]
        length = math.hypot(bx - ax, by - ay)
        while length > 0 and walked + length >= following:
            part = (following - walked) / length
            path.append([ax + part * (bx - ax), ay + part * (by - ay), at + part * (bt - at)])
            following += step
        walked += length
    return path


def _slows_at_corners(points):
    """La un colt mana aproape se opreste, apoi porneste in alta directie. Un traseu parcurs
    dupa formula trece prin colt cu viteza din jur."""
    step = 2
    walked = sum(math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) for i in range(1, len(points)))
    if not walked <= MAX_PATH_PX:
        return _none()
    path = _by_distance(points, step)
    size = len(path)
    if size < 60:
        return _none()
    reach = max(4, _round(size * 0.04))

    def speed_at(i):
        first, last = max(0, i - 2), min(size - 1, i + 2)
        time = path[last][2] - path[first][2]
        return (last - first) * step / time if time > 0 else None

    def turn_at(i):
        before = (path[i][0] - path[i - reach][0], path[i][1] - path[i - reach][1])
        after = (path[i + reach][0] - path[i][0], path[i + reach][1] - path[i][1])
        cos = (before[0] * after[0] + before[1] * after[1]) / ((math.hypot(*before) * math.hypot(*after)) or 1)
        return math.acos(max(-1, min(1, cos)))

    speeds = [speed for speed in (speed_at(i) for i in range(size)) if speed is not None]
    if len(speeds) < 40:
        return _none()
    typical = _median(speeds)
    turns = [turn_at(i) if reach <= i < size - reach else 0 for i in range(size)]
    slowdowns = []
    i = reach
    while i < size - reach:
        if turns[i] < math.pi / 3 or turns[i] < max(turns[i - reach:i + reach + 1]):
            i += 1
            continue
        near = [speed for speed in (speed_at(k) for k in range(i - reach, i + reach + 1)) if speed is not None]
        if near:
            slowdowns.append(_div(min(near), typical))
        i += reach + 1
    if len(slowdowns) < 2:
        return _none()
    slowdown = _median(slowdowns)
    if slowdown > 0.7:
        return _bot(slowdown, 2)
    return _human(slowdown) if slowdown < 0.5 else _none(slowdown)


def _moves_when_it_reports(attempt, points):
    """Un mouse sau un trackpad trimite un eveniment doar cand cursorul chiar s-a mutat.
    Un program care isi esantioneaza traseul la intervale fixe lasa pasi minusculi sau
    nuli acolo unde merge incet. Degetul si creionul trimit si stand pe loc: nu se judeca."""
    if attempt.get('pointerType') != 'mouse' or len(points) < 30:
        return _none()
    # fara primul si ultimul punct: apasarea si ridicarea vin si fara miscare
    still = 0
    for i in range(2, len(points) - 1):
        if math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) < 0.05:
            still += 1
    share = still / (len(points) - 3)
    if share > 0.05:
        return _bot(share, 2)
    return _human(share) if share < 0.02 else _none(share)


def _no_jitter(points):
    """Zgomotul adaugat de un program arunca linia inainte si inapoi; mana nu poate."""
    turns = 0
    reversals = 0
    last = None
    for i in range(1, len(points)):
        move = (points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
        if math.hypot(*move) < 1:
            continue
        if last is not None:
            turns += 1
            if move[0] * last[0] + move[1] * last[1] < 0:
                reversals += 1
        last = move
    if turns < 20:
        return _none()
    share = reversals / turns
    if share > 0.12:
        return _bot(share, 2)
    return _human(share) if share < 0.06 else _none(share)


def _no_ruler(points):
    """O bucata lunga, perfect dreapta, e calculata: mana se abate mereu putin (la desenele
    reale, cel putin 0.09 px pe o asemenea bucata). Exceptie: pe orizontala sau pe
    verticala, un trackpad da chiar aceeasi coordonata la rand, deci acolo nu se judeca."""
    moving = [
        point for i, point in enumerate(points)
        if i == 0 or point[0] != points[i - 1][0] or point[1] != points[i - 1][1]
    ]
    window = 12
    straightest = INF
    for i in range(len(moving) - window + 1):
        ax, ay = moving[i][0], moving[i][1]
        bx, by = moving[i + window - 1][0], moving[i + window - 1][1]
        chord = math.hypot(bx - ax, by - ay)
        if chord < 40 or abs(bx - ax) < 0.5 or abs(by - ay) < 0.5:
            continue
        off = 0
        for k in range(i + 1, i + window - 1):
            off = max(off, abs((bx - ax) * (moving[k][1] - ay) - (by - ay) * (moving[k][0] - ax)) / chord)
        straightest = min(straightest, off)
    if straightest == INF:
        return _none()
    return _bot(straightest, 2) if straightest < 0.02 else _human(straightest)


def _could_be(seen, shape) -> bool:
    """Desenul ar putea fi figura aceasta: seamana destul cu ea si coteste ca ea."""
    figure = FIGURE[shape]
    return (
        seen[shape] <= figure['limit'] * FIGURE_SLACK
        and figure['corners'][0] <= seen['corners'] <= figure['corners'][1]
        and seen['round'] >= figure['round']
        and seen['points'] >= figure['points']
    )


def _grade(seen, shape):
    """Cat de sigur e desenul figura ceruta: 'human' = sigur, 'none' = pe aproape, 'wrong' =
    nu e ea (o linie, o mazgaleala, alta figura). Valoarea e avansul fata de cea mai
    apropiata alta figura care ar putea fi; None daca nu e niciuna."""
    if seen['stretch'] > FIGURE_STRETCH or not _could_be(seen, shape):
        return _wrong(None)
    rivals = [seen[other] for other in FIGURE if other != shape and _could_be(seen, other)]
    lead = min(rivals) / max(seen[shape], 1e-9) if rivals else None
    if lead is not None and lead < 1 / FIGURE_LEAD:
        return _wrong(lead)
    sure = seen[shape] <= FIGURE[shape]['limit'] and (lead is None or lead >= FIGURE_LEAD)
    return _human(lead) if sure else _none(lead)


def _is_the_asked_figure(points, shape):
    """Desenul trebuie sa fie figura ceruta, macar pe aproape."""
    seen = resemblance(points) if isinstance(shape, str) and shape in FIGURE else None
    return _grade(seen, shape) if seen else _none()


def _closeness(points, shape):
    """Cat de aproape e desenul de figura din manual, fata de limita ei: sub 1 e prea exact."""
    distance = distance_from_ideal(points, shape) if isinstance(shape, str) else None
    return None if distance is None else distance / IDEAL_LIMIT[shape]


def _not_the_textbook_figure(ratio):
    """O mana nu nimereste figura ideala; un program care o calculeaza, da."""
    if ratio is None:
        return _none()
    if ratio < 1:
        return _bot(ratio, 2)
    return _human(ratio) if ratio >= 1.25 else _none(ratio)


def _not_all_accurate(ratios):
    """Un desen reusit i se poate intampla oricui; toate, la rand, nu. Se judeca media
    peste cel putin trei desene."""
    known = [ratio for ratio in ratios if ratio is not None]
    if len(known) < 3:
        return _none()
    typical = _mean(known)
    if typical < 1:
        return _bot(typical, 2)
    return _human(typical) if typical >= 1.25 else _none(typical)


def _cadence(raw):
    """Intervalele dintre puncte, in zecimi de milisecunda."""
    gaps = (_round((_n(raw[i + 1]) - _n(raw[i])) * 10) / 10 for i in range(len(raw) - 1))
    return [gap for gap in gaps if gap > 0]


def _device_rhythm(attempt):
    """Un dispozitiv real trimite puncte in ritmul lui, cu mici abateri: nici ceas, nici haos."""
    raw = _column(attempt, 'raw')
    if raw is None or len(raw) < 30:
        return _none()
    # un ceas rotunjit la milisecunda ascunde abaterile: nu se poate judeca
    if all(_is_whole(time) for time in raw):
        return _none()
    gaps = _cadence(raw)
    if len(gaps) < 30:
        return _none()
    counts = {}
    for gap in gaps:
        counts[gap] = counts.get(gap, 0) + 1
    clockwork = max(counts.values()) / len(gaps)
    typical = _median(gaps)
    steady = sum(1 for gap in gaps if abs(gap - typical) <= 0.15 * typical) / len(gaps)
    if clockwork >= 0.95:
        return _bot(clockwork, 2)
    # un ritm neregulat nu e dovada: unele dispozitive fara fir trimit asa
    return _human(steady) if steady >= 0.7 else _none(steady)


def _arrives_after_it_happens(attempt):
    """Un eveniment real ajunge in pagina la cateva milisecunde dupa ce s-a intamplat."""
    raw = _column(attempt, 'raw')
    arrival = _column(attempt, 'arrival')
    if raw is None or arrival is None or len(raw) < 20:
        return _none()
    lags = [_n(arrival[i]) - _n(time) for i, time in enumerate(raw) if i < len(arrival)]
    if len(lags) < 20:
        return _none()
    early = sum(1 for lag in lags if lag < -5) / len(lags)
    typical = _median(lags)
    if early > 0.1:
        return _bot(early, 2)
    # un ceas rotunjit la milisecunda (Safari, Firefox) nu poate arata o intarziere mica
    if all(_is_whole(time) for time in raw + arrival):
        return _none(typical)
    # sosire in aceeasi clipa: evenimentul a fost creat de un script din pagina
    if typical < 0.5:
        return _bot(typical, 2)
    return _human(typical) if typical <= 100 else _none(typical)


def _mouse_is_a_mouse(attempt):
    """Un mouse raporteaza apasare 0.5 cat e butonul apasat si latime 1, mereu."""
    if attempt.get('pointerType') != 'mouse':
        return _none()
    buttons = _column(attempt, 'buttons')
    points = [point for point in attempt['points'] if isinstance(point, dict)]
    if buttons is None or len(points) != len(buttons):
        return _none()
    wrong = 0
    for point, button in zip(points, buttons):
        pressure, width = point.get('pressure'), point.get('width')
        if (_is_number(pressure) and pressure != (0.5 if button else 0)) or (_is_number(width) and width != 1):
            wrong += 1
    return _bot(wrong, 2) if wrong > 0 else _human(0)


def _rest_after_press(points):
    """Cea mai lunga pauza dintre doua puncte pana cand linia se departeaza 5 px de apasare.
    Se masoara pauza, nu prima miscare: un clic poate zgaltai mouse-ul cu un pixel."""
    rest = 0
    for i in range(1, len(points)):
        rest = max(rest, points[i][2] - points[i - 1][2])
        if math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]) > 5:
            return rest
    return None


def _rests_after_pressing(attempts):
    """Apasarea si pornirea sunt doua gesturi: ca sa nimereasca punctul, mana se opreste,
    apasa, si abia apoi porneste. La desenele reale trec peste 100 ms; un traseu generat
    porneste in aceeasi clipa. Degetul poate ateriza din mers, deci nu se judeca."""
    held = [attempt for attempt in attempts if attempt.get('mode') != 'toggle']
    rests = [rest for rest in (_rest_after_press(_track(attempt)) for attempt in held) if rest is not None]
    if len(rests) < 2:
        return _none()
    longest = max(rests)
    if longest >= 80:
        return _human(longest)
    return _bot(longest, 2) if longest < 40 and all(attempt.get('pointerType') == 'mouse' for attempt in held) else _none(longest)


def _reaction(attempt, index):
    """Omul are nevoie de timp sa porneasca. La o figura noua trebuie sa citeasca cerinta si
    sa gaseasca punctul (in desenele reale, peste 2 s); la repetare ajunge mai putin."""
    time = attempt.get('reactionTime')
    if not _is_number(time):
        return _none()
    too_fast, natural = (250, 500) if index % PER_ROUND == 0 else (100, 200)
    if time < too_fast:
        return _bot(time, 2)
    return _human(time) if time >= natural else _none(time)


def _travels_to_the_dot(attempt, index, previous):
    """Cursorul nu sare: pana la punct lasa un drum. Degetul nu are drum, deci nu se judeca."""
    approach = attempt.get('approach')
    if attempt.get('pointerType') != 'mouse' or not isinstance(approach, list):
        return _none()
    steps = len(approach)
    if index == 0:
        # punctul nu apare niciodata sub cursor: fara niciun pas, cursorul a fost pus acolo
        if steps < 5:
            return _bot(steps, BOT_WEIGHT if steps == 0 else 2)
        return _human(steps) if steps >= 10 else _none(steps)
    # la al doilea desen cursorul poate fi deja pe punct; conteaza doar daca a sarit
    end = _track(previous)[-1]
    start = _track(attempt)[0]
    jump = math.hypot(start[0] - end[0], start[1] - end[1])
    if jump > 10 and steps < 3:
        return _bot(jump, 2)
    return _human(steps) if steps >= 3 else _none(steps)


# ── Verificarile perechii si ale sesiunii ────────────────────────────────────

def _timestamps(attempts):
    """Aceleasi momente de timp in doua desene, eventual intinse sau stranse la fel: unul e
    celalalt redat. Si acelasi dispozitiv are acelasi ritm in toate desenele."""
    timed = [attempt for attempt in attempts if len(_column(attempt, 'raw') or ()) >= 30]
    if len(timed) < 2:
        return _none()
    for i in range(len(timed)):
        for k in range(i + 1, len(timed)):
            a, b = _column(timed[i], 'raw'), _column(timed[k], 'raw')
            if len(a) != len(b) or not _n(a[-1]) > 0:
                continue
            stretch = _n(b[-1]) / a[-1]
            if all(abs(_n(b[at]) - _n(time) * stretch) < 0.25 for at, time in enumerate(a)):
                return _decisive(stretch)
    if any(attempt.get('pointerType') != timed[0].get('pointerType') for attempt in timed):
        return _none()
    paces = [_median(_cadence(_column(attempt, 'raw'))) for attempt in timed]
    spread = _div(_max(paces), _min(paces))
    return _bot(spread, 2) if spread > 1.1 else _human(spread)


def _never_the_same(attempts):
    """Nimeni nu asteapta si nu deseneaza de patru ori la fel de mult: un program cu pauze
    si durate fixe, da. Se judeca doar cu cel putin trei desene."""
    def spread(values):
        return _div(max(values) - min(values), _mean(values))

    reactions = [attempt.get('reactionTime') for attempt in attempts if _is_number(attempt.get('reactionTime'))]
    durations = []
    for attempt in attempts:
        points = _track(attempt)
        durations.append(points[-1][2] - points[0][2])
    if len(reactions) < 3 or len(durations) < 3:
        return _none()
    waits, lengths = spread(reactions), spread(durations)
    least = _min([waits, lengths])
    if waits < 0.05 or lengths < 0.02:
        return _bot(least, 2)
    return _human(least) if waits >= 0.2 and lengths >= 0.05 else _none(least)


def _starts_where_asked(attempt, start):
    """Serverul alege punctul de pornire; pagina nu lasa desenul sa inceapa din alta parte.
    Un desen care porneste de altundeva nu a fost facut pentru aceasta proba."""
    board = attempt.get('board')
    if not isinstance(start, list) or not isinstance(board, list):
        return _none()
    try:
        x, y = _track(attempt)[0][:2]
        away = math.hypot(x - start[0] * board[2], y - start[1] * board[3])
    except (IndexError, TypeError):
        return _none()
    reach = 28 if attempt.get('pointerType') == 'touch' else 16
    return _bot(away, 2) if away > reach + 8 else _human(away)


def _pair(first, second):
    a, b = signature(_track(first)), signature(_track(second))
    if a is None or b is None:
        return _none(), _none()
    found = difference(a, b)
    shape, time = found['shape'], found['time']
    # nimeni nu se repeta la fel; un program care se copiaza, da
    # doua desene care nu prea seamana nu spun nimic: sunt oameni care repeta prost
    if shape < 1e-6 and time < 1e-6:
        echo = _decisive(shape)
    elif shape < 0.03:
        echo = _bot(shape, 2)
    else:
        echo = _human(shape) if shape <= 0.6 else _none(shape)
    # acelasi ritm la sutime peste alta forma: o inregistrare peste care s-a pus zgomot.
    # La desenele reale ritmul difera cu cel putin 0.014; sub 0.007 e deja prea asemanator.
    if time < 0.003:
        rhythm = _bot(time, 2)
    else:
        rhythm = _bot(time) if time < 0.007 else _human(time)
    return echo, rhythm


def _server_clock(record):
    elapsed = record.get('elapsedMs')
    if not _is_number(elapsed):
        return _none()
    claimed = record.get('claimedMs')
    claimed = claimed if _is_number(claimed) else NAN
    times = record['attempts'][-1].get('times')
    last_up = times.get('up') if isinstance(times, dict) else None
    # nici desenele, nici tot ce povesteste pagina nu pot dura mai mult decat a vazut serverul
    if claimed > elapsed + CLOCK_SLACK_MS:
        return _decisive(elapsed - claimed)
    if _is_number(last_up) and last_up > elapsed + CLOCK_SLACK_MS:
        return _decisive(elapsed - last_up)
    return _human(elapsed - claimed)


LABELS = {
    'trusted': 'Evenimentele vin de la un dispozitiv real',
    'automation': 'Browserul nu e condus de un program',
    'touch': 'Tipul pointerului se potrivește cu dispozitivul',
    'clock': 'Timpii încap în ceasul serverului',
    'replay': 'Desenele nu au mai fost văzute',
    'echo': 'Desenul repetat seamănă cu primul fără să fie o copie',
    'rhythm': 'Ritmul desenului repetat diferă firesc',
    'timestamps': 'Niciun desen nu repetă momentele altuia',
    'variety': 'Pauzele și duratele nu se repetă la fel',
    'start': 'Desenul pornește din punctul cerut',
    'reaction': 'Timp de reacție omenesc',
    'travel': 'Cursorul a parcurs drumul până la punct',
    'device': 'Punctele sosesc în ritmul unui dispozitiv real',
    'arrival': 'Evenimentele ajung în pagină după ce s-au întâmplat',
    'mouse': 'Datele de mouse sunt cele ale unui mouse',
    'speed': 'Viteza variază de-a lungul desenului',
    'rest': 'Desenul pornește și se oprește lin',
    'corners': 'Mâna încetinește la colțuri',
    'press': 'O clipă de răgaz între apăsare și pornire',
    'jitter': 'Linia nu tremură ca un zgomot adăugat',
    'still': 'Punctele apar doar când cursorul se mișcă',
    'ruler': 'Nicio porțiune trasă cu rigla',
    'figure': 'Desenul e figura cerută',
    'ideal': 'Desenul nu e figura din manual',
    'accuracy': 'Desenele nu sunt toate aproape de figura ideală',
}


def judge(record: dict) -> dict:
    """Judeca o sesiune salvata. Intoarce { verdict, score, complete, respected, checks }, unde
    checks e lista verificarilor: { id, label, state, value, attempt? | round? }. `attempt` e
    numarul desenului, `round` al rundei; fara ele, verificarea e a intregii sesiuni."""
    attempts = record['attempts']
    challenge = record.get('challenge')
    rounds = challenge.get('rounds') if isinstance(challenge, dict) else None
    if rounds is None:
        rounds = [challenge if challenge is not None else {}]
    env = record.get('env')
    checks = []

    def add(check_id, result, **where):
        checks.append({'id': check_id, 'label': LABELS[check_id], **result, **where})

    version = record.get('v')
    complete = (
        _is_number(version) and version >= 2
        and isinstance(env, dict)
        and len(attempts) >= PER_ROUND
        and all(_column(attempt, 'raw') is not None and _column(attempt, 'arrival') is not None for attempt in attempts)
    )

    add('trusted', _human(True) if all(attempt.get('trusted') for attempt in attempts) else _decisive(False))
    if isinstance(env, dict):
        add('automation', _decisive(True) if env.get('webdriver') else _human(False))
        touches = env.get('maxTouchPoints')
        touch_without_screen = _is_number(touches) and touches == 0 and any(attempt.get('pointerType') == 'touch' for attempt in attempts)
        add('touch', _decisive(0) if touch_without_screen else _human(touches))
    add('clock', _server_clock(record))
    replay = record.get('replay')
    add('replay', _decisive('same') if replay == 'same' else _bot('near', 2) if replay == 'near' else _human(None))
    add('timestamps', _timestamps(attempts))
    add('variety', _never_the_same(attempts))
    add('press', _rests_after_pressing(attempts))

    for number in range(len(attempts) // PER_ROUND):
        echo, rhythm = _pair(attempts[number * PER_ROUND], attempts[number * PER_ROUND + 1])
        add('echo', echo, round=number)
        add('rhythm', rhythm, round=number)

    ratios = []
    for index, attempt in enumerate(attempts):
        points = _track(attempt)
        speed = _motion(points)
        asked = rounds[index // PER_ROUND] if index // PER_ROUND < len(rounds) else None
        asked = asked if isinstance(asked, dict) else {}
        figure = _is_the_asked_figure(points, asked.get('shape'))
        add('figure', figure, attempt=index)
        # cat de exact e desenul are sens doar daca e figura ceruta
        ratios.append(None if figure['state'] == 'wrong' else _closeness(points, asked.get('shape')))
        add('start', _starts_where_asked(attempt, asked.get('start')), attempt=index)
        add('reaction', _reaction(attempt, index), attempt=index)
        add('travel', _travels_to_the_dot(attempt, index, attempts[index - 1] if index > 0 else None), attempt=index)
        add('device', _device_rhythm(attempt), attempt=index)
        add('arrival', _arrives_after_it_happens(attempt), attempt=index)
        add('mouse', _mouse_is_a_mouse(attempt), attempt=index)
        add('speed', _speed_varies(speed), attempt=index)
        add('rest', _starts_and_ends_slow(speed), attempt=index)
        add('corners', _slows_at_corners(points), attempt=index)
        add('jitter', _no_jitter(points), attempt=index)
        add('still', _moves_when_it_reports(attempt, points), attempt=index)
        add('ruler', _no_ruler(points), attempt=index)
        add('ideal', _not_the_textbook_figure(ratios[index]), attempt=index)
    add('accuracy', _not_all_accurate(ratios))

    # greutatea fiecarei verificari, o singura data, oricate desene a picat
    tally = {}
    for check in checks:
        if check['state'] == 'none':
            continue
        entry = tally.setdefault(check['id'], {'judged': 0, 'failed': 0, 'weight': 0, 'decisive': False})
        entry['judged'] += 1
        if check['state'] == 'bot':
            entry['failed'] += 1
            entry['weight'] = max(entry['weight'], check['weight'])
            entry['decisive'] = entry['decisive'] or bool(check.get('decisive'))
    weight = 0
    impossible = False
    for entry in tally.values():
        impossible = impossible or entry['decisive']
        # o singura abatere din trei sau mai multe desene: indiciu slab
        weight += min(entry['weight'], 1) if entry['failed'] == 1 and entry['judged'] >= 3 else entry['weight']
    passed = sum(1 for check in checks if check['state'] == 'human')
    score = passed / len(checks)

    # proba cere figurile acelea: fara ele nu e trecuta, oricat de omeneasca ar fi miscarea.
    # Un singur desen gresit se iarta.
    figures = [check['state'] for check in checks if check['id'] == 'figure' and check['state'] != 'none']
    respected = figures.count('wrong') <= (FORGIVEN if len(figures) >= FORGIVEN_FROM else 0)

    verdict = 'unclear'
    if impossible or weight >= BOT_WEIGHT:
        verdict = 'bot'
    elif complete and respected and weight <= 1 and score >= HUMAN_SHARE:
        verdict = 'human'
    return {'verdict': verdict, 'score': score, 'complete': bool(complete), 'respected': respected, 'checks': checks}
