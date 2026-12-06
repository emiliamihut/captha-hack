"""Desenul fata de figurile ideale (cerc, inima, stea), in doua feluri:

  distance_from_ideal  cat de exact e desenul; o mana nu nimereste figura din manual
  resemblance          cu care figura seamana si cum coteste linia, ca sa stim daca s-a
                       desenat ce s-a cerut
"""

from __future__ import annotations

import math

import numpy as np

SAMPLES = 64
TURN_DEG = 4


def _resample(points, count: int = SAMPLES):
    """`count` puncte la distante egale de-a lungul traseului."""
    arc = [0.0]
    for i in range(1, len(points)):
        arc.append(arc[i - 1] + math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
    length = arc[-1]
    if not length > 0:
        return None
    out = []
    j = 0
    for i in range(count):
        target = length * i / (count - 1)
        while j < len(arc) - 2 and arc[j + 1] < target:
            j += 1
        part = (target - arc[j]) / ((arc[j + 1] - arc[j]) or 1)
        out.append([
            points[j][0] + part * (points[j + 1][0] - points[j][0]),
            points[j][1] + part * (points[j + 1][1] - points[j][1]),
        ])
    return out


def _normalize(points):
    """Centrul in origine si raza medie 1: pozitia si marimea nu mai conteaza."""
    center_x = sum(point[0] for point in points) / len(points)
    center_y = sum(point[1] for point in points) / len(points)
    radius = math.sqrt(sum((x - center_x) ** 2 + (y - center_y) ** 2 for x, y in points) / len(points))
    return [[(x - center_x) / radius, (y - center_y) / radius] for x, y in points] if radius > 0 else None


def _curve(at, steps: int = 1000):
    return [at(i / steps * 2 * math.pi) for i in range(steps + 1)]


def _corners(count: int, radius_of, turn: float):
    out = []
    for k in range(count + 1):
        angle = -math.pi / 2 + k * turn
        out.append([radius_of(k) * math.cos(angle), radius_of(k) * math.sin(angle)])
    return out


def _heart(t: float):
    return [16 * math.sin(t) ** 3, -(13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t))]


# Steaua are doua feluri de a fi desenata dintr-o miscare: cu linii care se taie sau pe contur.
OUTLINES = {
    'circle': [_curve(lambda t: [math.cos(t), math.sin(t)])],
    'heart': [_curve(_heart)],
    'star': [
        _corners(5, lambda k: 1, 4 * math.pi / 5),
        _corners(10, lambda k: 0.45 if k % 2 else 1, math.pi / 5),
    ],
}

_poses = {}


def _poses_of(shape: str) -> np.ndarray:
    """Fiecare figura ideala, in toate rotirile, si in oglinda: calculate o singura data."""
    if shape not in _poses:
        every = []
        for outline in OUTLINES[shape]:
            ideal = _normalize(_resample(outline))
            for flip in (1, -1):
                for degrees in range(0, 360, TURN_DEG):
                    cos, sin = math.cos(degrees * math.pi / 180), math.sin(degrees * math.pi / 180)
                    every.append([[flip * x * cos - y * sin, flip * x * sin + y * cos] for x, y in ideal])
        _poses[shape] = np.array(every)
    return _poses[shape]


def distance_from_ideal(points, shape):
    """Distanta dintre desen si figura ideala, in raze medii ale figurii: 0 = figura din manual.

    Nu conteaza unde, cat de mare, in ce directie sau din ce colt a fost desenata.
    Intoarce None pentru o figura necunoscuta sau un desen fara lungime.
    """
    if shape not in OUTLINES:
        return None
    sampled = _resample(points)
    drawn = _normalize(sampled) if sampled else None
    if not drawn:
        return None
    poses = _poses_of(shape)
    # patratul distantei de la fiecare punct al desenului la fiecare punct al fiecarei poze
    gaps = ((np.array(drawn)[None, :, None, :] - poses[:, None, :, :]) ** 2).sum(axis=-1)
    there = np.sqrt(gaps.min(axis=2)).mean(axis=1)  # de la desen la figura
    back = np.sqrt(gaps.min(axis=1)).mean(axis=1)  # de la figura la desen
    return float(((there + back) / 2).min())


# --- Ce figura e? ---
# Aici conteaza si ordinea in care a fost trasa linia: o mazgaleala poate trece aproape
# de toate punctele unei stele, dar nu le parcurge ca o stea.

# Omul nu inchide mereu figura si uneori trece putin peste capat.
COVERAGE = (0.8, 0.9, 1, 1.1)
STARTS = 48
RING = 480
# O figura turtita mai mult de atat nu mai e indreptata.
MAX_STRETCH = 4
CORNER_SPAN = 2
CORNER_DEG = 80
# De la atatea grade in sus, coltul e un varf, ca la o stea.
POINT_DEG = 100


def _round(value: float) -> int:
    """Rotunjire ca Math.round din JavaScript."""
    return math.floor(value + 0.5)


def _spread(points):
    """Imprastierea punctelor: centrul, axa pe care sunt cele mai intinse si cat de tare."""
    center_x = sum(point[0] for point in points) / len(points)
    center_y = sum(point[1] for point in points) / len(points)
    xx = yy = xy = 0.0
    for x, y in points:
        xx += (x - center_x) ** 2
        yy += (y - center_y) ** 2
        xy += (x - center_x) * (y - center_y)
    half, tilt = (xx + yy) / 2, math.hypot((xx - yy) / 2, xy)
    return center_x, center_y, half + tilt, max(0.0, half - tilt), math.atan2(2 * xy, xx - yy) / 2


def _level(points):
    """Aduce traseul la aceeasi intindere pe ambele axe si la marimea 1: un oval devine cerc,
    o inima lata devine o inima obisnuita. Pozitia, marimea si turtirea nu mai conteaza."""
    center_x, center_y, major, minor, angle = _spread(points)
    if not major > 0:
        return None
    cos, sin = math.cos(angle), math.sin(angle)
    along = 1 / math.sqrt(major)
    across = 1 / math.sqrt(max(minor, major / MAX_STRETCH ** 2))
    out = [
        [((x - center_x) * cos + (y - center_y) * sin) * along, ((y - center_y) * cos - (x - center_x) * sin) * across]
        for x, y in points
    ]
    size = math.sqrt(sum(x * x + y * y for x, y in out))
    return [[x / size, y / size] for x, y in out]


_routes = {}


def _routes_of(shape: str) -> np.ndarray:
    """Fiecare figura, pornita din orice loc, in ambele sensuri, inchisa mai mult sau mai putin."""
    if shape not in _routes:
        every = []
        for outline in OUTLINES[shape]:
            ring = _resample(outline, RING + 1)[:RING]
            for coverage in COVERAGE:
                for start in range(STARTS):
                    first = _round(start * RING / STARTS)
                    route = _level(_resample([ring[(first + i) % RING] for i in range(_round(coverage * RING) + 1)]))
                    every.append(route)
                    every.append([[-x, y] for x, y in route])
        _routes[shape] = np.array(every)
    return _routes[shape]


def _wrap(angle: float) -> float:
    return math.atan2(math.sin(angle), math.cos(angle))


def _turning(path):
    """Cum coteste linia: cate colturi ascutite are, cate dintre ele sunt varfuri intoarse
    in aceeasi parte (cele intoarse invers se scad) si cate grade coteste lin, in afara
    colturilor. Un cerc coteste doar lin; o stea, doar in varfuri, toate in aceeasi parte."""
    last = len(path) - 1
    heading = [math.atan2(path[i + 1][1] - path[i][1], path[i + 1][0] - path[i][0]) for i in range(last)]
    # cu cat se schimba directia in fiecare punct, cu semn
    step = [0.0] + [_wrap(heading[i] - heading[i - 1]) * (180 / math.pi) for i in range(1, last)] + [0.0]
    turns = {}
    for i in range(CORNER_SPAN, len(path) - CORNER_SPAN):
        before = math.atan2(path[i][1] - path[i - CORNER_SPAN][1], path[i][0] - path[i - CORNER_SPAN][0])
        after = math.atan2(path[i + CORNER_SPAN][1] - path[i][1], path[i + CORNER_SPAN][0] - path[i][0])
        turns[i] = abs(_wrap(after - before)) * (180 / math.pi)
    corners = 0
    one_way = other_way = 0
    cornered = set()
    for i, turn in turns.items():
        if turn < CORNER_DEG:
            continue
        # un colt e varful unei intoarceri, nu fiecare punct din ea
        near = range(max(CORNER_SPAN, i - CORNER_SPAN), min(len(path) - CORNER_SPAN, i + CORNER_SPAN + 1))
        if not all(turns[k] < turn or (turns[k] == turn and k >= i) for k in near):
            continue
        corners += 1
        own = [k for k in range(i - CORNER_SPAN, i + CORNER_SPAN + 1) if 0 < k < last and k not in cornered]
        cornered.update(own)
        swing = sum(step[k] for k in own)
        if swing >= POINT_DEG:
            one_way += 1
        elif swing <= -POINT_DEG:
            other_way += 1
    smooth = sum(abs(step[k]) for k in range(len(path)) if k not in cornered)
    return corners, abs(one_way - other_way), smooth


def resemblance(points):
    """Cat de bine seamana desenul cu fiecare figura, urmarind linia de la un capat la altul:
    0 = aceeasi figura, 1 = nimic in comun. Nu conteaza unde, cat de mare, cat de turtita,
    in ce sens sau din ce punct al figurii a fost desenata.

    Intoarce { circle, heart, star, corners, points, round, stretch } sau None pentru un
    desen fara lungime. corners, points si round spun cum coteste linia (vezi _turning).
    """
    path = _resample(points)
    drawn = _level(path) if path else None
    if not drawn:
        return None
    _, _, major, minor, _ = _spread(path)
    corners, points_one_way, smooth = _turning(path)
    result = {
        'corners': corners, 'points': points_one_way, 'round': smooth,
        'stretch': math.sqrt(major / minor) if minor > 0 else math.inf,
    }
    line = np.array(drawn)
    for shape in OUTLINES:
        routes = _routes_of(shape)
        # cea mai buna rotire are forma inchisa: produsul celor doua trasee ca numere complexe
        real = (routes[:, :, 0] * line[:, 0] + routes[:, :, 1] * line[:, 1]).sum(axis=1)
        imaginary = (routes[:, :, 0] * line[:, 1] - routes[:, :, 1] * line[:, 0]).sum(axis=1)
        best = max(0.0, float((real * real + imaginary * imaginary).max()))
        result[shape] = math.sqrt(max(0.0, 1 - best))
    return result
