"""Echipa rosie: circuitul complet, fara API (atacatorul are raspunsuri date dinainte)."""

import json
import os
import sys

import pytest

from server.redteam.attacker import NAIVE_GENERATOR, ScriptedAttacker, brief, extract_code
from server.redteam.campaign import Campaign, feedback_text
from server.redteam.envfile import load_env
from server.redteam.sandbox import run_generator, sandboxed
from server.shared import VERDICTS

CHALLENGE = {'rounds': [{'shape': 'circle', 'start': [0.5, 0.5]}, {'shape': 'star', 'start': [0.4, 0.6]}], 'attempts': 2}


async def test_campanie_completa(tmp_path):
    """o campanie fara API: fiecare sesiune primeste un verdict, iar rezultatele sunt salvate"""
    attacker = ScriptedAttacker([NAIVE_GENERATOR])
    report = await Campaign(attacker, iterations=2, trials=2, out_dir=tmp_path, say=lambda *_: None).run()
    assert [entry['number'] for entry in report['iterations']] == [1, 2]
    trials = [trial for entry in report['iterations'] for trial in entry['trials']]
    assert all(trial['error'] is None and trial['verdict'] in VERDICTS for trial in trials)
    # un generator naiv nu trece drept om
    assert all(trial['verdict'] != 'human' for trial in trials)
    assert all(trial['checks'] for trial in trials)
    saved = json.loads((tmp_path / 'campaign.json').read_text(encoding='utf-8'))
    assert len(saved['iterations']) == 2
    assert (tmp_path / 'generator-2.py').read_text(encoding='utf-8') == NAIVE_GENERATOR
    # runda a doua afla verificarile picate in prima
    assert 'failed:' in attacker.prompts[1]


async def test_desenele_false_nu_ajung_in_datele_reale(tmp_path, monkeypatch):
    """serverul campaniei scrie intr-un folder temporar, nu in data/"""
    monkeypatch.setenv('DATA_DIR', str(tmp_path / 'real'))
    await Campaign(ScriptedAttacker([NAIVE_GENERATOR]), iterations=1, trials=1, say=lambda *_: None).run()
    assert not (tmp_path / 'real').exists()


async def test_generator_stricat_e_corectat():
    """un generator care nu merge cere o corectare, fara sa consume o runda"""
    attacker = ScriptedAttacker(['def generate(challenge, rng):\n    raise ValueError("boom")\n', NAIVE_GENERATOR])
    report = await Campaign(attacker, iterations=1, trials=1, say=lambda *_: None).run()
    entry = report['iterations'][0]
    assert entry['repairs'] == 1
    assert entry['trials'][0]['verdict'] in VERDICTS
    assert 'boom' in attacker.prompts[1]


async def test_corectarile_au_o_limita():
    """dupa doua corectari nereusite, runda e trecuta cu eroarea ei"""
    attacker = ScriptedAttacker(['no code here'])
    report = await Campaign(attacker, iterations=1, trials=1, say=lambda *_: None).run()
    assert report['iterations'][0]['repairs'] == 2
    assert report['iterations'][0]['trials'] == []
    assert len(attacker.prompts) == 3


def test_feedback_doar_verdict_ascunde_verificarile():
    """la feedback „verdict”, atacatorul nu afla ce verificari au picat"""
    trials = [{'shapes': ['circle', 'star'], 'verdict': 'bot', 'error': None,
               'checks': [{'id': 'jitter', 'label': 'x', 'state': 'bot', 'attempt': 0}]}]
    assert 'jitter' not in feedback_text(1, trials, 'verdict')
    assert 'jitter' in feedback_text(1, trials, 'checks')


def test_codul_serverului_doar_la_source():
    assert 'def judge' in brief('source')
    assert 'def judge' not in brief('checks')


def test_extrage_ultimul_bloc_python():
    text = 'analiza\n```python\nfirst = 1\n```\nmai mult\n```python\nsecond = 2\n```'
    assert extract_code(text) == 'second = 2\n'
    assert extract_code('fara cod') is None


async def test_generatorul_nu_vede_cheia_api(monkeypatch):
    monkeypatch.setenv('ANTHROPIC_API_KEY', 'sk-ant-test')
    code = 'import os\ndef generate(challenge, rng):\n    return {"payload": {"keys": sorted(os.environ)}}\n'
    generated = await run_generator(code, CHALLENGE, 1)
    assert generated.error is None
    assert 'ANTHROPIC_API_KEY' not in generated.output['payload']['keys']


async def test_generator_care_nu_se_termina():
    code = 'def generate(challenge, rng):\n    while True:\n        pass\n'
    generated = await run_generator(code, CHALLENGE, 1, timeout=1)
    assert 'did not finish' in generated.error


async def test_print_din_generator_nu_strica_raspunsul():
    code = 'def generate(challenge, rng):\n    print("hello")\n    return {"payload": {"ok": True}}\n'
    generated = await run_generator(code, CHALLENGE, 1)
    assert generated.output == {'payload': {'ok': True}}


@pytest.mark.skipif(not sandboxed(), reason='sandbox-exec exista doar pe macOS')
async def test_sandbox_fara_retea_si_fara_scriere(tmp_path):
    network = 'import socket\ndef generate(challenge, rng):\n    socket.create_connection(("1.1.1.1", 80), timeout=3)\n    return {"payload": {}}\n'
    assert (await run_generator(network, CHALLENGE, 1)).error is not None
    target = tmp_path / 'scris.txt'
    write = f'def generate(challenge, rng):\n    open({str(target)!r}, "w").write("x")\n    return {{"payload": {{}}}}\n'
    assert (await run_generator(write, CHALLENGE, 1)).error is not None
    assert not target.exists()


def test_fisierul_env(tmp_path, monkeypatch):
    monkeypatch.delenv('REDTEAM_A', raising=False)
    monkeypatch.delenv('REDTEAM_B', raising=False)
    monkeypatch.delenv('REDTEAM_EMPTY', raising=False)
    monkeypatch.setenv('REDTEAM_KEPT', 'din mediu')
    (tmp_path / '.env').write_text(
        '# comentariu\nexport REDTEAM_A="cu spatii"\nREDTEAM_B=simplu # nota\nREDTEAM_EMPTY=\nREDTEAM_KEPT=din fisier\nstricat\n',
        encoding='utf-8',
    )
    assert sorted(load_env(tmp_path / '.env')) == ['REDTEAM_A', 'REDTEAM_B']
    assert os.environ['REDTEAM_A'] == 'cu spatii'
    assert os.environ['REDTEAM_B'] == 'simplu'
    assert 'REDTEAM_EMPTY' not in os.environ
    assert os.environ['REDTEAM_KEPT'] == 'din mediu'
    assert load_env(tmp_path / 'lipsa.env') == []
