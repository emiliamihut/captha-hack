"""Ce are serverul in comun cu paginile si cu dispozitivele.

Aceleasi valori stau si in shared/*.js, pentru paginile din browser, si in player.swift.
test/test_shared.py verifica faptul ca cele doua parti nu s-au despartit.
"""

from __future__ import annotations

import json
import math

# ── Canalul catre dispozitiv (shared/device-channel.js) ───────────────────────

VERSION = 2
LABEL = 'esti-uman/device/v2'
ENROLL_LABEL = 'esti-uman/enroll/v2'
PROOF_TEXT = 'proof'
SEALED_EVENTS = ('probe', 'device:state')
FRAME_BYTES = 256
NONCE_BYTES = 32
PUBLIC_KEY_BYTES = 65


def _finite(value):
    """Aceeasi valoare, cu None in locul numerelor care nu incap in JSON (NaN, infinit)."""
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, dict):
        return {key: _finite(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_finite(item) for item in value]
    return value


def to_json(value) -> str:
    """JSON compact, ca JSON.stringify din JavaScript: NaN si infinit devin null."""
    try:
        return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
    except ValueError:
        return json.dumps(_finite(value), ensure_ascii=False, separators=(',', ':'), allow_nan=False)


def pack(message) -> bytes:
    """Mesajul ca octeti: lungimea pe 2 octeti, JSON-ul, apoi zerouri pana la un multiplu de FRAME_BYTES."""
    text = to_json(message).encode('utf-8')
    if len(text) > 0xFFFF:
        raise ValueError('message too long')
    size = -(-(len(text) + 2) // FRAME_BYTES) * FRAME_BYTES
    return (len(text).to_bytes(2, 'big') + text).ljust(size, b'\0')


def unpack(data: bytes):
    length = int.from_bytes(data[:2], 'big') if len(data) >= 2 else -1
    if length < 0 or length > len(data) - 2:
        raise ValueError('bad frame')
    return json.loads(data[2:2 + length].decode('utf-8'))


# ── Proba haptica (shared/haptic.js) ──────────────────────────────────────────
# Timpii vin din testele pe trackpad: 130 ms vibratie, 250 ms pauza.

CODE_LENGTH = 4
MAX_DIGIT = 5

LEAD_MS = 1500  # pauza inainte de primul puls: omul se pregateste, motorul porneste
PULSE_MS = 130
GAP_MS = 250
ANSWER_MS = 10_000  # timp de raspuns dupa cea mai lunga cifra


def play_ms(digit: int) -> int:
    """Cat dureaza redarea unei cifre, de la primire pana la sfarsitul ultimului puls."""
    return LEAD_MS + digit * PULSE_MS + (digit - 1) * GAP_MS


# Aceeasi fereastra pentru orice cifra: durata ei nu spune nimic despre cod.
WINDOW_MS = play_ms(MAX_DIGIT) + ANSWER_MS


def digit_pattern(digit: int) -> list:
    """Tiparul pentru navigator.vibrate: [vibratie, pauza, vibratie, ...] in ms.

    Primul element e 0, ca redarea sa inceapa cu pauza de pregatire.
    """
    pattern = [0, LEAD_MS]
    for pulse in range(digit):
        if pulse > 0:
            pattern.append(GAP_MS)
        pattern.append(PULSE_MS)
    return pattern


# ── Proba de luminozitate (shared/brightness.js) ──────────────────────────────
# Acelasi interval de observare pentru orice numar: durata lui nu spune nimic despre cod.

BRIGHTNESS_CODE_LENGTH = 1
BRIGHTNESS_MAX_DIGIT = 9
BRIGHTNESS_OBSERVE_MS = 7000
BRIGHTNESS_WINDOW_MS = 39_000


# ── Verdicte (shared/verdict.js) ──────────────────────────────────────────────

VERDICTS = ('human', 'unclear', 'bot')


def combine_verdicts(verdicts) -> str:
    """Verdictul sesiunii, din verdictele probelor terminate.

    Regula de pornire: un "bot" decide; altfel ajunge un singur "human".
    E o decizie de produs, nu una tehnica: se schimba aici si in shared/verdict.js.
    """
    verdicts = list(verdicts)
    if not verdicts:
        return 'pending'
    if 'bot' in verdicts:
        return 'bot'
    if 'human' in verdicts:
        return 'human'
    return 'unclear'
