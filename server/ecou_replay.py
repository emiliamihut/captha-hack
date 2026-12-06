"""Memoria desenelor Ecou: recunoaste un desen trimis din nou, chiar mutat, marit, rotit
sau intors in oglinda.

Un om nu isi repeta nici forma, nici ritmul la sutime; o inregistrare redata, da.
Memoria traieste cat serverul: dupa o repornire, desenele vechi nu mai sunt stiute.
"""

from __future__ import annotations

import math
from collections import deque

import numpy as np

SAMPLES = 32
LIMIT = 5000
# Pragurile sunt alese cu grija, nu masurate pe oameni: 'near' doar opreste un "human".
SAME = 1e-6
NEAR_SHAPE = 0.02  # din raza medie a desenului
NEAR_TIME = 0.01  # din durata desenului


class Signature:
    """Forma si ritmul unui desen: `shape` are SAMPLES randuri [x, y], `time` are SAMPLES valori."""

    def __init__(self, shape: np.ndarray, time: np.ndarray):
        self.shape = shape
        self.time = time

    def mirrored(self) -> 'Signature':
        return Signature(self.shape * np.array([-1.0, 1.0]), self.time)


def signature(points):
    """Forma si ritmul unui desen, in puncte la distante egale pe traseu. None daca nu are lungime."""
    track = [point if isinstance(point, (list, tuple)) else [point['x'], point['y'], point['t']] for point in points]
    arc = [0.0]
    for i in range(1, len(track)):
        arc.append(arc[i - 1] + math.hypot(track[i][0] - track[i - 1][0], track[i][1] - track[i - 1][1]))
    length = arc[-1]
    duration = track[-1][2] - track[0][2]
    if not length > 0:
        return None

    shape = []
    time = []
    j = 0
    for i in range(SAMPLES):
        target = length * i / (SAMPLES - 1)
        while j < len(arc) - 2 and arc[j + 1] < target:
            j += 1
        span = arc[j + 1] - arc[j]
        part = (target - arc[j]) / span if span > 0 else 0

        def at(k):
            return track[j][k] + part * (track[j + 1][k] - track[j][k])

        shape.append([at(0), at(1)])
        time.append((at(2) - track[0][2]) / duration if duration > 0 else 0)

    # centrul in origine si raza medie 1: mutarea si marirea nu mai conteaza
    center_x = sum(x for x, _ in shape) / SAMPLES
    center_y = sum(y for _, y in shape) / SAMPLES
    radius = math.sqrt(sum((x - center_x) ** 2 + (y - center_y) ** 2 for x, y in shape) / SAMPLES)
    if not radius > 0:
        return None
    return Signature(
        np.array([[(x - center_x) / radius, (y - center_y) / radius] for x, y in shape]),
        np.array(time, dtype=float),
    )


def _differences(drawn: Signature, shapes: np.ndarray, times: np.ndarray):
    """Diferentele dintre un desen si mai multe desene vechi: (forma, ritm), cate una pentru fiecare."""
    dot = (drawn.shape[:, 0] * shapes[:, :, 0] + drawn.shape[:, 1] * shapes[:, :, 1]).sum(axis=1)
    cross = (drawn.shape[:, 0] * shapes[:, :, 1] - drawn.shape[:, 1] * shapes[:, :, 0]).sum(axis=1)
    shape = np.sqrt(np.maximum(0, 2 - 2 * np.hypot(dot, cross) / SAMPLES))
    time = np.abs(drawn.time - times).sum(axis=1) / SAMPLES
    return shape, time


def difference(a: Signature, b: Signature) -> dict:
    """Cat difera doua desene ca forma (dupa cea mai buna rotire) si ca ritm."""
    shape, time = _differences(a, b.shape[None], b.time[None])
    return {'shape': float(shape[0]), 'time': float(time[0])}


class ReplayMemory:
    def __init__(self):
        self._seen = deque(maxlen=LIMIT)

    def match(self, points):
        """'same' = copia unui desen vechi, 'near' = aproape identic, None = desen nou."""
        fresh = signature(points)
        if fresh is None or not self._seen:
            return None
        shapes = np.stack([old.shape for old in self._seen])
        times = np.stack([old.time for old in self._seen])
        found = None
        # rotirea nu acopera oglindirea: desenul e cautat si intors
        for drawn in (fresh, fresh.mirrored()):
            shape, time = _differences(drawn, shapes, times)
            if bool(((shape <= SAME) & (time <= SAME)).any()):
                return 'same'
            if bool(((shape < NEAR_SHAPE) & (time < NEAR_TIME)).any()):
                found = 'near'
        return found

    def remember(self, points) -> None:
        fresh = signature(points)
        if fresh is not None:
            self._seen.append(fresh)
