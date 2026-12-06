"""Proba haptica, cifra cu cifra:

  - codul se face pe server si pleaca doar spre dispozitiv, ca tipar de vibratii
  - fiecare cifra are aceeasi fereastra de timp, oricare ar fi ea
  - pe parcurs pagina nu afla nimic (nici cifra, nici daca a nimerit-o); verdictul vine la final
  - o cifra corecta sosita inainte sa se termine vibratia ei nu a fost simtita: "bot"
"""

from __future__ import annotations

import secrets

from ..errors import HttpError
from ..shared import CODE_LENGTH, MAX_DIGIT, WINDOW_MS, digit_pattern, play_ms


def _challenge(step: int) -> dict:
    """Ce vede pagina la fiecare pas."""
    return {'length': CODE_LENGTH, 'maxDigit': MAX_DIGIT, 'step': step, 'windowMs': WINDOW_MS}


def _play_next(ctx) -> bool:
    """Trimite dispozitivului cifra urmatoare. Intoarce False daca dispozitivul lipseste."""
    secret = ctx.secret
    index = len(secret['answers'])
    sent = ctx.send_to_device('play', {
        'step': index + 1,
        'of': CODE_LENGTH,
        'pattern': digit_pattern(secret['code'][index]),
        'windowMs': WINDOW_MS,
    })
    secret['step_started_at'] = ctx.now()
    return sent


def _finish(ctx, verdict: str, score, details: dict) -> dict:
    """Inchide proba: dispozitivul afla ca s-a terminat, pagina primeste verdictul."""
    ctx.send_to_device('end', {})
    return {'result': {'verdict': verdict, 'score': score, 'details': details}}


def _judge(ctx) -> dict:
    answers = ctx.secret['answers']
    correct = sum(1 for answer in answers if answer['correct'])
    details = {'correct': correct, 'of': CODE_LENGTH, 'times': [answer['ms'] for answer in answers]}
    if any(answer['early'] for answer in answers):
        return _finish(ctx, 'bot', 0, {
            **details,
            'note': 'O cifră corectă a sosit înainte să se termine vibrația ei. Un om nu ar fi putut s-o simtă.',
        })
    if correct == CODE_LENGTH:
        return _finish(ctx, 'human', 1, {**details, 'note': 'Toate cifrele corecte.'})
    # Un cod gresit nu dovedeste un bot, doar ca nu am putut confirma un om.
    return _finish(ctx, 'unclear', correct / CODE_LENGTH, {**details, 'note': f'{correct} din {CODE_LENGTH} cifre corecte.'})


def _digit_of(payload):
    """Cifra trimisa, daca e un intreg intre 1 si MAX_DIGIT; altfel None."""
    digit = payload.get('digit') if isinstance(payload, dict) else None
    if isinstance(digit, bool) or not isinstance(digit, (int, float)) or digit != int(digit):
        return None
    return int(digit) if 1 <= digit <= MAX_DIGIT else None


class HapticProbe:
    id = 'haptic'
    title = 'Cod prin vibrații'
    description = 'Simți cifrele ca vibrații, pe telefon sau pe trackpad, una câte una, și le apeși aici. Pagina nu le primește niciodată.'
    needs_device = True
    max_attempts = 3
    mistakes_to_bot = True  # raspunsul gresit e greseala; la limita de greseli, verdict "bot"
    # fiecare cifra poate folosi toata fereastra, plus rezerva pentru retea
    ttl_ms = CODE_LENGTH * WINDOW_MS + 5_000

    def start(self, ctx) -> dict:
        ctx.secret['code'] = [secrets.randbelow(MAX_DIGIT) + 1 for _ in range(CODE_LENGTH)]
        ctx.secret['answers'] = []
        if not _play_next(ctx):
            raise HttpError(409, 'device_required', 'Dispozitivul s-a deconectat. Redeschide pagina lui.')
        return _challenge(1)

    def submit(self, ctx, payload) -> dict:
        digit = _digit_of(payload)
        if digit is None:
            raise HttpError(400, 'bad_payload', f'Trimite {{ digit }} cu o cifră între 1 și {MAX_DIGIT}.')
        secret = ctx.secret
        index = len(secret['answers'])
        ms = ctx.now() - secret['step_started_at']
        if ms > WINDOW_MS:
            return _finish(ctx, 'unclear', 0, {'reason': 'timeout', 'note': f'Timpul pentru cifra {index + 1} a expirat.'})

        expected = secret['code'][index]
        correct = digit == expected
        # corecta inainte de sfarsitul vibratiei: raspunsul nu a venit din vibratie
        secret['answers'].append({'correct': correct, 'early': correct and ms < play_ms(expected), 'ms': ms})

        if len(secret['answers']) == CODE_LENGTH:
            return _judge(ctx)
        if not _play_next(ctx):
            return _finish(ctx, 'unclear', 0, {'reason': 'device_lost', 'note': 'Dispozitivul s-a deconectat în timpul probei.'})
        # Acelasi raspuns pentru cifra corecta sau gresita: pagina nu afla nimic pe parcurs.
        return {'next': _challenge(len(secret['answers']) + 1)}


probe = HapticProbe()
