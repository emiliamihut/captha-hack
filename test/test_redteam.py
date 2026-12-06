"""Echipa rosie: circuitul complet, fara API (atacatorul are raspunsuri date dinainte)."""

import json
import os

import pytest

from server.redteam.attacker import NAIVE_GENERATOR, ScriptedAttacker, brief, extract_code
from server.redteam.campaign import Campaign, fitness, latest_campaign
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
    attacker = ScriptedAttacker([None])  # raspuns fara bloc de cod
    report = await Campaign(attacker, iterations=1, trials=1, say=lambda *_: None).run()
    assert report['iterations'][0]['repairs'] == 2
    assert report['iterations'][0]['trials'] == []
    assert len(attacker.prompts) == 3


async def test_feedback_doar_verdict_ascunde_verificarile_si_scorul():
    """la feedback „verdict”, atacatorul nu afla nici verificarile, nici scorul"""
    hidden = ScriptedAttacker([NAIVE_GENERATOR])
    await Campaign(hidden, iterations=2, trials=1, feedback='verdict', say=lambda *_: None).run()
    assert 'failed:' not in hidden.prompts[1] and 'Score' not in hidden.prompts[1]
    shown = ScriptedAttacker([NAIVE_GENERATOR])
    await Campaign(shown, iterations=2, trials=1, feedback='checks', say=lambda *_: None).run()
    assert 'failed:' in shown.prompts[1] and 'Score' in shown.prompts[1]


def test_scorul_sesiunii():
    """scorul creste cu verificarile trecute si cu verdictul; o eroare are 0"""
    checks = [{'id': 'a', 'state': 'human'}, {'id': 'b', 'state': 'bot'}, {'id': 'c', 'state': 'none'}]
    assert fitness({'verdict': 'bot', 'checks': checks, 'error': None}) == 35.0
    assert fitness({'verdict': 'unclear', 'checks': checks, 'error': None}) == 50.0
    assert fitness({'verdict': 'human', 'checks': checks[:1], 'error': None}) == 100.0
    assert fitness({'verdict': None, 'checks': [], 'error': 'boom'}) == 0.0


async def test_jurnalul_ipotezelor_si_impingerea_spre_altceva():
    """atacatorul primeste jurnalul tuturor ipotezelor; fara progres, e impins sa schimbe abordarea"""
    attacker = ScriptedAttacker([NAIVE_GENERATOR])
    report = await Campaign(attacker, iterations=4, trials=1, say=lambda *_: None).run()
    assert [entry['hypothesis'] for entry in report['notebook']] == [f'scripted reply {n}' for n in (1, 2, 3, 4)]
    assert 'scripted reply 1' in attacker.prompts[3] and 'scripted reply 3' in attacker.prompts[3]
    # acelasi generator: nicio runda nu bate prima, iar replay-ul il face chiar mai slab
    assert report['best'] == 1
    assert 'substantially different approach' not in attacker.prompts[1]
    assert 'substantially different approach' in attacker.prompts[3]


async def test_se_opreste_cand_toate_sesiunile_trec(monkeypatch):
    """o runda in care toate sesiunile trec drept om e descoperirea: campania se opreste"""
    import server.redteam.campaign as campaign

    async def passing(self, code):
        return {'shapes': ['circle', 'star'], 'verdict': 'human', 'checks': [], 'error': None, 'fitness': 100.0}

    monkeypatch.setattr(campaign.Campaign, '_trial', passing)
    report = await Campaign(ScriptedAttacker([NAIVE_GENERATOR]), iterations=5, trials=2, say=lambda *_: None).run()
    assert len(report['iterations']) == 1
    assert 'every session passed' in report['stopped']


async def test_continua_de_la_campania_anterioara(tmp_path):
    """--continue: campania noua porneste de la jurnalul si cel mai bun generator al celei vechi"""
    root = tmp_path / 'redteam'
    await Campaign(ScriptedAttacker([NAIVE_GENERATOR]), iterations=2, trials=1, out_dir=root / '2026-01-01', say=lambda *_: None).run()
    previous = latest_campaign(root, 'checks')
    assert previous['folder'] == '2026-01-01'
    assert latest_campaign(root, 'verdict') is None
    attacker = ScriptedAttacker([NAIVE_GENERATOR])
    report = await Campaign(attacker, iterations=1, trials=1, previous=previous, out_dir=root / '2026-01-02', say=lambda *_: None).run()
    assert 'Previous campaigns already tried' in attacker.prompts[0]
    assert 'scripted reply 2' in attacker.prompts[0] and NAIVE_GENERATOR in attacker.prompts[0]
    assert [entry['campaign'] for entry in report['priorNotebook']] == ['2026-01-01', '2026-01-01']
    # o a treia campanie le stie pe amandoua
    third = await Campaign(ScriptedAttacker([NAIVE_GENERATOR]), iterations=1, trials=1, previous=latest_campaign(root, 'checks'),
                           say=lambda *_: None).run()
    assert [entry['campaign'] for entry in third['priorNotebook']] == ['2026-01-01', '2026-01-01', '2026-01-02']


def test_extrage_ipoteza():
    from server.redteam.attacker import extract_hypothesis
    assert extract_hypothesis('**Hypothesis:** jitter fixes `jitter`\nmore') == 'jitter fixes `jitter'
    assert extract_hypothesis('no line here\n```python\n# Hypothesis: in code\n```') is None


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


async def test_raportul_arata_desenele(tmp_path):
    """report.html are fiecare desen al fiecarei sesiuni si referinta omului real"""
    await Campaign(ScriptedAttacker([NAIVE_GENERATOR]), iterations=2, trials=2, out_dir=tmp_path, say=lambda *_: None).run()
    page = (tmp_path / 'report.html').read_text(encoding='utf-8')
    assert page.count('class="draw"') == 2 * 2 * 4 + 3  # 4 desene pe sesiune + 3 de referinta
    assert 'Runda 2' in page and 'om real' in page
    assert 'class="evolution"' in page and 'Jurnalul ipotezelor' in page and 'class="matrix"' in page
    saved = json.loads((tmp_path / 'campaign.json').read_text(encoding='utf-8'))
    assert len(saved['iterations'][0]['trials'][0]['drawings'][0]['points']) == 120
