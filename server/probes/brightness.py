"""Proba de luminozitate:

  - numarul se face pe server si pleaca doar spre helperul de luminozitate, criptat
  - helperul scade luminozitatea ecranului de atatea ori si o aduce la loc; omul numara
  - pagina poate raspunde abia dupa intervalul de observare, acelasi pentru orice numar
  - fara confirmarea helperului ca a redat la timp, raspunsul nu poate da "human"
"""

from __future__ import annotations

import secrets
import uuid

from ..errors import HttpError
from ..shared import BRIGHTNESS_CODE_LENGTH as CODE_LENGTH
from ..shared import BRIGHTNESS_MAX_DIGIT as MAX_DIGIT
from ..shared import BRIGHTNESS_OBSERVE_MS as OBSERVE_MS
from ..shared import BRIGHTNESS_WINDOW_MS as WINDOW_MS


def _challenge(step: int, play_id: str) -> dict:
    """Ce vede pagina la fiecare pas."""
    return {'playId': play_id, 'length': CODE_LENGTH, 'maxDigit': MAX_DIGIT, 'step': step,
            'observeMs': OBSERVE_MS, 'windowMs': WINDOW_MS}


def _play(ctx) -> bool:
    """Trimite helperului numarul urmator. Intoarce False daca helperul lipseste sau inca reda."""
    secret = ctx.secret
    secret['play_id'] = str(uuid.uuid4())
    sent = ctx.send_to_device('play', {'id': secret['play_id'], 'digit': secret['code'][len(secret['answers'])]})
    secret['started'] = ctx.now()
    return sent


def _unclear(note: str) -> dict:
    return {'result': {'verdict': 'unclear', 'score': None, 'details': {'note': note}}}


def _digit_of(payload):
    """Cifra trimisa, daca e un intreg intre 1 si MAX_DIGIT; altfel None."""
    digit = payload.get('digit') if isinstance(payload, dict) else None
    if isinstance(digit, bool) or not isinstance(digit, (int, float)) or digit != int(digit):
        return None
    return int(digit) if 1 <= digit <= MAX_DIGIT else None


class BrightnessProbe:
    id = 'brightness'
    title = 'Verificare prin lumină'
    description = 'Numără de câte ori scade luminozitatea fizică și revine la nivelul inițial.'
    needs_device = True
    max_attempts = 3
    mistakes_to_bot = True  # raspunsul gresit e greseala; la limita de greseli, verdict "bot"
    ttl_ms = CODE_LENGTH * WINDOW_MS + 5_000

    def start(self, ctx) -> dict:
        ctx.secret['code'] = [secrets.randbelow(MAX_DIGIT) + 1 for _ in range(CODE_LENGTH)]
        ctx.secret['answers'] = []
        if not _play(ctx):
            raise HttpError(409, 'brightness_unavailable', 'Helperul de luminozitate nu este disponibil sau încă redă o secvență.')
        return _challenge(1, ctx.secret['play_id'])

    def submit(self, ctx, payload) -> dict:
        digit = _digit_of(payload)
        if digit is None:
            raise HttpError(400, 'bad_payload', f'Alege o cifră între 1 și {MAX_DIGIT}.')
        secret = ctx.secret
        ms = ctx.now() - secret['started']
        if ms > WINDOW_MS:
            return _unclear('Timpul a expirat.')
        # Aceeasi regula de timp pentru orice cifra, corecta sau nu.
        if ms < OBSERVE_MS:
            raise HttpError(409, 'brightness_wait', 'Așteaptă sfârșitul intervalului de observare.')
        playback = ctx.brightness_playback(secret['play_id'], secret['started'] + OBSERVE_MS)
        if playback == 'pending':
            ctx.send_to_device('cancel', {'id': secret['play_id']})
            return _unclear('Dispozitivul nu a terminat în intervalul de observare. Reia proba.')
        if playback != 'ok':
            return _unclear('Helperul nu a confirmat redarea. Verifică dispozitivul și reia proba.')

        secret['answers'].append(digit == secret['code'][len(secret['answers'])])
        if len(secret['answers']) < CODE_LENGTH:
            if not _play(ctx):
                return _unclear('Dispozitivul nu mai este disponibil.')
            return {'next': _challenge(len(secret['answers']) + 1, secret['play_id'])}
        passed = all(secret['answers'])
        # Pagina nu afla cifrele corecte si nici cate a nimerit.
        return {'result': {
            'verdict': 'human' if passed else 'unclear',
            'score': 1 if passed else 0,
            'details': {'note': 'Codul a fost reprodus corect.' if passed else 'Codul nu a fost reprodus corect.'},
        }}


probe = BrightnessProbe()
