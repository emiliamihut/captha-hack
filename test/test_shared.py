"""Valorile din server/shared.py trebuie sa fie aceleasi cu cele din shared/*.js, pe care le
folosesc paginile din browser. Testul citeste fisierele JS si le compara."""

import re
from pathlib import Path

from server import shared
from server.devices import CODE_ALPHABET, CODE_LENGTH as PAIR_CODE_LENGTH
from server.ecou_verdict import LABELS

ROOT = Path(__file__).resolve().parent.parent


def constants(file: str) -> dict:
    """Constantele simple dintr-un fisier JS: `export const NUME = valoare;`."""
    text = (ROOT / file).read_text(encoding='utf-8')
    found = {}
    for name, value in re.findall(r"^export const ([A-Z_]+) = (.+?);\s*(?://.*)?$", text, flags=re.MULTILINE):
        value = value.strip()
        if re.fullmatch(r"'[^']*'", value):
            found[name] = value[1:-1]
        elif re.fullmatch(r'[\d_]+', value):
            found[name] = int(value)
        elif re.fullmatch(r"\[('[^']*'(, )?)+\]", value):
            found[name] = re.findall(r"'([^']*)'", value)
    return found


def test_canalul_de_dispozitiv():
    """canalul către dispozitiv: aceleași constante în Python și în paginile din browser"""
    js = constants('shared/device-channel.js')
    assert js == {
        'VERSION': shared.VERSION,
        'LABEL': shared.LABEL,
        'ENROLL_LABEL': shared.ENROLL_LABEL,
        'PROOF_TEXT': shared.PROOF_TEXT,
        'SEALED_EVENTS': list(shared.SEALED_EVENTS),
        'FRAME_BYTES': shared.FRAME_BYTES,
        'NONCE_BYTES': shared.NONCE_BYTES,
        'PUBLIC_KEY_BYTES': shared.PUBLIC_KEY_BYTES,
    }


def test_proba_haptica():
    """proba haptică: aceiași timpi în Python și în paginile din browser"""
    js = constants('shared/haptic.js')
    for name in ('CODE_LENGTH', 'MAX_DIGIT', 'LEAD_MS', 'PULSE_MS', 'GAP_MS', 'ANSWER_MS'):
        assert js[name] == getattr(shared, name), name
    assert shared.WINDOW_MS == shared.play_ms(shared.MAX_DIGIT) + shared.ANSWER_MS


def test_proba_de_luminozitate():
    """proba de luminozitate: aceiași timpi în Python și în pagină și helper"""
    js = constants('shared/brightness.js')
    assert js['CODE_LENGTH'] == shared.BRIGHTNESS_CODE_LENGTH
    assert js['MAX_DIGIT'] == shared.BRIGHTNESS_MAX_DIGIT
    assert js['OBSERVE_MS'] == shared.BRIGHTNESS_OBSERVE_MS
    assert js['WINDOW_MS'] == shared.BRIGHTNESS_WINDOW_MS
    # helperul are timp sa termine redarea inainte ca pagina sa poata raspunde
    assert shared.BRIGHTNESS_OBSERVE_MS < shared.BRIGHTNESS_WINDOW_MS


def test_verdictele():
    """verdictele: aceleași nume în Python și în paginile din browser"""
    text = (ROOT / 'shared/verdict.js').read_text(encoding='utf-8')
    listed = re.search(r'export const VERDICTS = \[(.*?)\]', text).group(1)
    assert re.findall(r"'([^']*)'", listed) == list(shared.VERDICTS)


def test_pack_si_unpack():
    """un mesaj împachetat are mereu un multiplu de FRAME_BYTES și se despachetează la fel"""
    for message in ({}, {'probe': 'haptic', 'type': 'play', 'payload': {'pattern': [0, 1500, 130]}}, {'text': 'ț' * 300}):
        packed = shared.pack(message)
        assert len(packed) % shared.FRAME_BYTES == 0
        assert shared.unpack(packed) == message
    assert len(shared.pack({'type': 'end'})) == shared.FRAME_BYTES


def test_codul_de_legare():
    """codul de legare: patru caractere, fără cele care se confundă"""
    assert PAIR_CODE_LENGTH == 4
    assert not set('0O1IL') & set(CODE_ALPHABET)
    assert len(set(CODE_ALPHABET)) == len(CODE_ALPHABET) == 31


def test_etichetele_verificarilor_ecou():
    """fiecare verificare Ecou are o etichetă de afișat"""
    assert all(isinstance(text, str) and text for text in LABELS.values())
    assert len(LABELS) == 25
