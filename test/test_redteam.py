"""Echipa rosie: circuitul complet, fara API (atacatorul are raspunsuri date dinainte).

Testul joaca rolul celui care tine site-ul: il porneste separat, cu ceasul lui. Campania
il vede doar prin adresa lui, ca un vizitator.
"""

import json
import os
import time
from types import SimpleNamespace

import pytest

from harness import Clock
from server.redteam.attacker import NAIVE_GENERATOR, ScriptedAttacker, extract_code
from server.redteam.campaign import Campaign, SiteRefused, fitness, latest_campaign
from server.redteam.envfile import load_env
from server.redteam.sandbox import run_generator, sandboxed
from server.shared import VERDICTS

CHALLENGE = {'rounds': [{'shape': 'circle', 'start': [0.5, 0.5]}, {'shape': 'star', 'start': [0.4, 0.6]}], 'attempts': 2}


@pytest.fixture
async def site(boot):
    """Site-ul testat, pornit separat. Asteptarea campaniei muta ceasul site-ului, ca testul sa nu stea."""
    clock = Clock(int(time.time() * 1000))
    service = await boot(now=clock, production=False, bot_ban_ms=0)

    async def sleep(seconds):
        clock.time += int(seconds * 1000)

    return SimpleNamespace(url=service.url, data_dir=service.data_dir, clock=clock,
                           args={'target': service.url, 'sleep': sleep, 'say': lambda *_: None})


async def test_campanie_completa(tmp_path, site):
    """o campanie fara API: fiecare sesiune primeste un verdict, iar rezultatele sunt salvate"""
    attacker = ScriptedAttacker([NAIVE_GENERATOR])
    report = await Campaign(attacker, iterations=2, trials=2, out_dir=tmp_path, **site.args).run()
    assert [entry['number'] for entry in report['iterations']] == [1, 2]
    assert report['target'] == site.url
    trials = [trial for entry in report['iterations'] for trial in entry['trials']]
    assert all(trial['error'] is None and trial['verdict'] in VERDICTS for trial in trials)
    # un generator naiv nu trece drept om
    assert all(trial['verdict'] != 'human' for trial in trials)
    saved = json.loads((tmp_path / 'campaign.json').read_text(encoding='utf-8'))
    assert len(saved['iterations']) == 2
    assert (tmp_path / 'generator-2.py').read_text(encoding='utf-8') == NAIVE_GENERATOR


async def test_testerul_afla_doar_verdictul(site):
    """din afara site-ului: atacatorul vede verdictele, nu verificarile si nici codul serverului"""
    attacker = ScriptedAttacker([NAIVE_GENERATOR])
    report = await Campaign(attacker, iterations=2, trials=1, **site.args).run()
    assert all(trial['checks'] == [] for entry in report['iterations'] for trial in entry['trials'])
    assert 'verdict' in attacker.prompts[1] and 'failed' not in attacker.prompts[1]
    assert 'def judge' not in attacker.prompts[0] and 'black-box' in attacker.prompts[0]
    # scorul vine doar din verdict
    assert all(trial['fitness'] in (0.0, 50.0, 100.0) for entry in report['iterations'] for trial in entry['trials'])


async def test_testerul_asteapta_cat_dureaza_desenele(site):
    """nu exista ceas fals in campanie: asteapta cat spune generatorul inainte sa trimita"""
    waited = []

    async def sleep(seconds):
        waited.append(seconds)
        site.clock.time += int(seconds * 1000)

    await Campaign(ScriptedAttacker([NAIVE_GENERATOR]), iterations=1, trials=1, **{**site.args, 'sleep': sleep}).run()
    assert len(waited) == 1 and waited[0] > 1


async def test_site_oprit_sau_care_blocheaza(boot):
    """un site care nu raspunde, sau care blocheaza testerul mult timp, opreste campania cu un mesaj clar"""
    with pytest.raises(SiteRefused, match='nu raspunde'):
        await Campaign(ScriptedAttacker([NAIVE_GENERATOR]), target='http://127.0.0.1:9', iterations=1, trials=1,
                       say=lambda *_: None).run()
    clock = Clock(int(time.time() * 1000))
    service = await boot(now=clock, production=False, bot_ban_ms=10 * 60_000)

    async def sleep(seconds):
        clock.time += int(seconds * 1000)

    campaign = Campaign(ScriptedAttacker([NAIVE_GENERATOR]), target=service.url, iterations=3, trials=1, sleep=sleep,
                        say=lambda *_: None)
    with pytest.raises(SiteRefused, match='BOT_BAN_MINUTES=0'):
        await campaign.run()
    assert len(campaign.report['iterations']) == 1  # prima sesiune a luat "bot", apoi adresa a ramas blocata


async def test_asteapta_blocarea_scurta(boot):
    """cu blocarea implicita de 30 s dupa un "bot", testerul asteapta sa expire si continua"""
    clock = Clock(int(time.time() * 1000))
    service = await boot(now=clock, production=False)
    assert service.config.bot_ban_ms == 30_000

    async def sleep(seconds):
        clock.time += int(seconds * 1000)

    said = []
    report = await Campaign(ScriptedAttacker([NAIVE_GENERATOR]), target=service.url, iterations=3, trials=1, sleep=sleep,
                            say=said.append).run()
    assert len(report['iterations']) == 3
    assert all(entry['trials'][0]['verdict'] in VERDICTS for entry in report['iterations'])
    assert 0 < report['banWaitS'] <= 2 * 30 + 20
    assert sum('blocat adresa' in line for line in said) == 1


async def test_generator_stricat_e_corectat(site):
    """un generator care nu merge cere o corectare, fara sa consume o runda"""
    attacker = ScriptedAttacker(['def generate(challenge, rng):\n    raise ValueError("boom")\n', NAIVE_GENERATOR])
    report = await Campaign(attacker, iterations=1, trials=1, **site.args).run()
    entry = report['iterations'][0]
    assert entry['repairs'] == 1
    assert entry['trials'][0]['verdict'] in VERDICTS
    assert 'boom' in attacker.prompts[1]


async def test_corectarile_au_o_limita(site):
    """dupa doua corectari nereusite, runda e trecuta cu eroarea ei"""
    attacker = ScriptedAttacker([None])  # raspuns fara bloc de cod
    report = await Campaign(attacker, iterations=1, trials=1, **site.args).run()
    assert report['iterations'][0]['repairs'] == 2
    assert report['iterations'][0]['trials'] == []
    assert len(attacker.prompts) == 3


def test_scorul_sesiunii():
    """scorul vine doar din verdict; o eroare are 0"""
    assert fitness({'verdict': 'bot', 'checks': [], 'error': None}) == 0.0
    assert fitness({'verdict': 'unclear', 'checks': [], 'error': None}) == 50.0
    assert fitness({'verdict': 'human', 'checks': [], 'error': None}) == 100.0
    assert fitness({'verdict': None, 'checks': [], 'error': 'boom'}) == 0.0


async def test_jurnalul_ipotezelor_si_impingerea_spre_altceva(monkeypatch, site):
    """atacatorul primeste jurnalul tuturor ipotezelor; fara progres, e impins sa schimbe abordarea"""
    import server.redteam.campaign as campaign

    scores = iter([50.0, 0.0, 33.3, 0.0])

    async def scored(self, code):
        return {'shapes': ['circle', 'star'], 'verdict': 'bot', 'checks': [], 'error': None, 'fitness': next(scores)}

    monkeypatch.setattr(campaign.Campaign, '_trial', scored)
    attacker = ScriptedAttacker([NAIVE_GENERATOR])
    report = await Campaign(attacker, iterations=4, trials=1, **site.args).run()
    assert [entry['hypothesis'] for entry in report['notebook']] == [f'scripted reply {n}' for n in (1, 2, 3, 4)]
    assert 'scripted reply 1' in attacker.prompts[3] and 'scripted reply 3' in attacker.prompts[3]
    assert report['best'] == 1
    assert 'substantially different approach' not in attacker.prompts[1]
    assert 'substantially different approach' in attacker.prompts[3]


async def test_se_opreste_cand_toate_sesiunile_trec(monkeypatch, site):
    """o runda in care toate sesiunile trec drept om e descoperirea: campania se opreste"""
    import server.redteam.campaign as campaign

    async def passing(self, code):
        return {'shapes': ['circle', 'star'], 'verdict': 'human', 'checks': [], 'error': None, 'fitness': 100.0}

    monkeypatch.setattr(campaign.Campaign, '_trial', passing)
    report = await Campaign(ScriptedAttacker([NAIVE_GENERATOR]), iterations=5, trials=2, **site.args).run()
    assert len(report['iterations']) == 1
    assert 'every session passed' in report['stopped']


async def test_continua_de_la_campania_anterioara(tmp_path, site):
    """--continue: campania noua porneste de la jurnalul si cel mai bun generator al celei vechi"""
    root = tmp_path / 'redteam'
    # o campanie veche, din cele care vedeau verificarile serverului, nu e continuata
    (root / '2025-12-31').mkdir(parents=True)
    (root / '2025-12-31' / 'campaign.json').write_text(json.dumps({'feedback': 'checks', 'iterations': [{'number': 1}]}))
    assert latest_campaign(root) is None
    await Campaign(ScriptedAttacker([NAIVE_GENERATOR]), iterations=2, trials=1, out_dir=root / '2026-01-01', **site.args).run()
    previous = latest_campaign(root)
    assert previous['folder'] == '2026-01-01'
    attacker = ScriptedAttacker([NAIVE_GENERATOR])
    report = await Campaign(attacker, iterations=1, trials=1, previous=previous, out_dir=root / '2026-01-02', **site.args).run()
    assert 'Previous campaigns already tried' in attacker.prompts[0]
    assert 'scripted reply 2' in attacker.prompts[0] and NAIVE_GENERATOR in attacker.prompts[0]
    assert [entry['campaign'] for entry in report['priorNotebook']] == ['2026-01-01', '2026-01-01']
    # o a treia campanie le stie pe amandoua
    third = await Campaign(ScriptedAttacker([NAIVE_GENERATOR]), iterations=1, trials=1, previous=latest_campaign(root),
                           **site.args).run()
    assert [entry['campaign'] for entry in third['priorNotebook']] == ['2026-01-01', '2026-01-01', '2026-01-02']


def test_extrage_ipoteza():
    from server.redteam.attacker import extract_hypothesis
    assert extract_hypothesis('**Hypothesis:** jitter fixes `jitter`\nmore') == 'jitter fixes `jitter'
    assert extract_hypothesis('no line here\n```python\n# Hypothesis: in code\n```') is None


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


async def test_raportul_arata_desenele(tmp_path, site):
    """report.html are fiecare desen al fiecarei sesiuni, referinta omului real si adresa site-ului"""
    await Campaign(ScriptedAttacker([NAIVE_GENERATOR]), iterations=2, trials=2, out_dir=tmp_path, **site.args).run()
    page = (tmp_path / 'report.html').read_text(encoding='utf-8')
    assert page.count('class="draw"') == 2 * 2 * 4 + 3  # 4 desene pe sesiune + 3 de referinta
    assert 'Runda 2' in page and 'om real' in page and site.url in page
    assert 'class="evolution"' in page and 'Jurnalul ipotezelor' in page
    assert 'class="matrix"' not in page  # site-ul nu spune verificarile
    saved = json.loads((tmp_path / 'campaign.json').read_text(encoding='utf-8'))
    assert len(saved['iterations'][0]['trials'][0]['drawings'][0]['points']) == 120
