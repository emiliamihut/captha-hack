"""Campania: atacatorul evolueaza de la o runda la alta, din afara site-ului.

Testerul e un client ca oricare altul: vorbeste cu site-ul pornit separat (npm start)
doar prin HTTP, la adresa data, si afla doar ce afla orice vizitator, adica verdictul
fiecarei sesiuni. Nu porneste serverul, nu citeste fisierele sau codul lui si nu are
ceasul lui: asteapta de-adevaratelea cat dureaza desenele pe care le trimite.

La fiecare runda: o ipoteza si un generator, incercat pe cateva sesiuni noi. Scorul
rundei e media verdictelor ("human" 100, "unclear" 50, "bot" 0). Atacatorul primeste
inapoi verdictele, jurnalul ipotezelor si cea mai buna runda; daca nu mai progreseaza,
e impins sa incerce altceva. O runda trecuta in intregime opreste campania.
"""

from __future__ import annotations

import asyncio
import json
import secrets
from pathlib import Path
from typing import Optional

import aiohttp

from ..shared import to_json
from ..store import iso_now
from .attacker import brief
from .report import compact
from .report import write as write_report
from .sandbox import run_generator, sandboxed

DEFAULT_TARGET = 'http://127.0.0.1:3000'
MAX_REPAIRS = 2
MAX_WAIT_MS = 170_000
# fara un scor nou mai bun atatea runde: atacatorul e impins sa schimbe abordarea
PLATEAU = 2
VERDICT_POINTS = {'human': 1.0, 'unclear': 0.5, 'bot': 0.0}
# dupa un "bot", site-ul blocheaza adresa o vreme (implicit 30 s): testerul asteapta, ca un program rabdator
BAN_RETRY_S = 10
BAN_PATIENCE_S = 120


class SiteRefused(Exception):
    """Site-ul a refuzat testerul (blocat, prea multe cereri, indisponibil): campania se opreste."""


def _default_wait(payload: dict) -> int:
    """Cat ar astepta un program cuminte: pana dupa ultimul desen povestit."""
    ends = [0]
    for attempt in payload.get('attempts') or []:
        times = attempt.get('times') if isinstance(attempt, dict) else None
        up = times.get('up') if isinstance(times, dict) else None
        if isinstance(up, (int, float)):
            ends.append(up)
    return int(max(ends)) + 500


def _wait_of(output: dict) -> int:
    wait = output.get('wait_ms')
    if not isinstance(wait, (int, float)) or isinstance(wait, bool):
        wait = _default_wait(output['payload'])
    return int(min(max(wait, 0), MAX_WAIT_MS))


def fitness(trial: dict) -> float:
    """0-100 din verdict, singurul lucru pe care site-ul il spune; o eroare are 0."""
    if trial.get('error') or trial.get('verdict') is None:
        return 0.0
    return round(100 * VERDICT_POINTS.get(trial['verdict'], 0.0), 1)


def _mean(values) -> float:
    values = list(values)
    return round(sum(values) / len(values), 1) if values else 0.0


def _verdicts(trials: list) -> str:
    return ', '.join(trial['verdict'] or 'error' for trial in trials) or 'no drawings'


def _sessions_text(trials: list) -> list:
    lines = []
    for index, trial in enumerate(trials, 1):
        head = f'Session {index} (shapes: {", ".join(trial["shapes"]) or "?"}): '
        lines.append(head + (f'error: {trial["error"]}' if trial['error'] else f'verdict {trial["verdict"]}'))
    return lines


def notebook_text(entries: list) -> list:
    """Jurnalul ipotezelor: ce a incercat atacatorul si ce verdicte a primit."""
    lines = []
    for entry in entries:
        source = f'{entry["campaign"]} ' if entry.get('campaign') else ''
        lines.append(f'- {source}round {entry["number"]}: {entry.get("hypothesis") or "(no hypothesis stated)"} '
                     f'-> score {entry["fitness"]}, {entry["passed"]}/{entry["trials"]} human')
    return lines


def latest_campaign(root: Path, exclude: Optional[Path] = None) -> Optional[dict]:
    """Cea mai noua campanie din afara site-ului (cu `target`), cu cel putin o runda.
    Campaniile vechi, care vedeau verificarile serverului, nu sunt continuate."""
    if not root.is_dir():
        return None
    for folder in sorted((path for path in root.iterdir() if path.is_dir()), reverse=True):
        if exclude is not None and folder.resolve() == Path(exclude).resolve():
            continue
        try:
            report = json.loads((folder / 'campaign.json').read_text(encoding='utf-8'))
        except (OSError, ValueError):
            continue
        if report.get('target') and report.get('iterations'):
            report['folder'] = folder.name
            return report
    return None


class Campaign:
    def __init__(self, attacker, *, target=DEFAULT_TARGET, iterations=6, trials=3, out_dir=None, max_cost=None,
                 previous=None, say=print, sleep=asyncio.sleep):
        self.attacker = attacker
        self.target = target.rstrip('/')
        self.iterations = iterations
        self.trials = trials
        self.out_dir = Path(out_dir) if out_dir else None
        self.max_cost = max_cost
        self.previous = previous
        self.say = say
        self.sleep = sleep  # asteptarea dinaintea trimiterii; testele o pot scurta
        self._ban_noted = False
        self.best = None  # runda cu cel mai mare scor de pana acum
        self.since_best = 0
        self.report = {
            'startedAt': iso_now(),
            'model': getattr(attacker, 'model', None),
            'target': self.target,
            'feedback': 'verdict',
            'trialsPerIteration': trials,
            'sandboxed': sandboxed(),
            'continuedFrom': previous.get('folder') if previous else None,
            # jurnalul campaniilor anterioare, cu numele fiecareia: se aduna de la o campanie la alta
            'priorNotebook': (previous.get('priorNotebook') or []) + [
                {**entry, 'campaign': previous['folder']} for entry in previous.get('notebook') or []
            ] if previous else [],
            'notebook': [],
            'iterations': [],
            'cost': 0.0,
            'stopped': None,
        }

    # ── Site-ul, din afara ───────────────────────────────────────────────────

    async def _api(self, method: str, route: str, body=None):
        try:
            async with self._http.request(method, f'{self.target}/api{route}', json=body) as response:
                try:
                    data = await response.json(content_type=None)
                except ValueError:
                    data = None
                return response.status, data if isinstance(data, dict) else {}
        except aiohttp.ClientError as error:
            raise SiteRefused(f'site-ul de la {self.target} nu raspunde ({error})') from error

    @staticmethod
    def _refused(step: str, status: int, data: dict) -> SiteRefused:
        message = data.get('message') or data.get('error') or 'fara mesaj'
        hint = ''
        if data.get('error') == 'access_denied':
            hint = (f'\nSite-ul tine adresa blocata mai mult de {BAN_PATIENCE_S} s dupa un verdict "bot". '
                    'Pentru test, porneste-l cu o blocare scurta sau oprita: BOT_BAN_MINUTES=0 npm start')
        return SiteRefused(f'{step}: site-ul a raspuns {status} ({message}){hint}')

    async def _new_session(self) -> dict:
        """O sesiune noua; daca adresa e blocata dupa un "bot", asteapta sa expire blocarea."""
        waited = 0
        while True:
            status, session = await self._api('POST', '/sessions', {})
            if status == 201 and 'id' in session:
                return session
            if session.get('error') != 'access_denied' or waited >= BAN_PATIENCE_S:
                raise self._refused('sesiune noua', status, session)
            if not self._ban_noted:
                self._ban_noted = True
                self.say(f'  site-ul a blocat adresa dupa un „bot”; reincerc la {BAN_RETRY_S} s pana expira blocarea')
            await self.sleep(BAN_RETRY_S)
            waited += BAN_RETRY_S
            self.report['banWaitS'] = self.report.get('banWaitS', 0) + BAN_RETRY_S

    async def _trial(self, code: str) -> dict:
        session = await self._new_session()
        sid = session['id']
        status, started = await self._api('POST', f'/sessions/{sid}/probes/ecou/start')
        if status != 200 or not isinstance(started.get('challenge'), dict):
            raise self._refused('pornirea probei Ecou', status, started)
        challenge = started['challenge']
        trial = {'shapes': [asked.get('shape') for asked in challenge.get('rounds') or []], 'verdict': None, 'checks': [], 'error': None}
        generated = await run_generator(code, challenge, secrets.randbelow(2**31))
        if generated.error:
            trial['error'] = generated.error
            trial['fitness'] = 0.0
            return trial
        wait = _wait_of(generated.output)
        trial['waitMs'] = wait
        attempts = generated.output['payload'].get('attempts')
        trial['drawings'] = [
            {'points': compact(attempt.get('points')), 'dot': attempt.get('dot')}
            for attempt in (attempts if isinstance(attempts, list) else []) if isinstance(attempt, dict)
        ]
        await self.sleep(wait / 1000)  # cat ar dura desenele pe care le trimite
        status, reply = await self._api('POST', f'/sessions/{sid}/probes/ecou/submit', generated.output['payload'])
        verdict = (reply.get('result') or {}).get('verdict') if status == 200 else None
        if verdict in VERDICT_POINTS:
            trial['verdict'] = verdict
        elif status in (400, 409, 410, 422):
            trial['error'] = f'site answered {status}: {reply.get("message") or reply.get("error")}'
        else:
            raise self._refused('trimiterea desenelor', status, reply)
        trial['fitness'] = fitness(trial)
        return trial

    async def _run_all(self, code: str) -> list:
        # sesiuni separate, in paralel: fiecare asteapta cat dureaza desenele ei
        return list(await asyncio.gather(*(self._trial(code) for _ in range(self.trials))))

    # ── Ce afla atacatorul ───────────────────────────────────────────────────

    def first_prompt(self) -> str:
        text = brief()
        if not self.previous:
            return text
        best = max(self.previous['iterations'], key=lambda entry: entry.get('fitness', 0))
        lines = [text, '', 'Previous campaigns already tried these ideas:', *notebook_text(self.report['priorNotebook'])]
        if best.get('code'):
            lines += [f'Its best generator (round {best["number"]}, score {best.get("fitness")}):', f'```python\n{best["code"]}```',
                      'Start from what you learned there; do not repeat ideas that did not help.']
        return '\n'.join(lines)

    def feedback_text(self, entry: dict) -> str:
        """Verdictele rundei, jurnalul si, la nevoie, impingerea spre altceva."""
        lines = [f'Results of generator {entry["number"]}: {entry["passed"]} of {len(entry["trials"])} sessions judged human '
                 f'(score {entry["fitness"]}; best so far {self.best["fitness"]} in round {self.best["number"]}).']
        lines += _sessions_text(entry['trials'])
        lines += ['', 'Lab notebook so far:', *notebook_text(self.report['notebook'])]
        if self.best['number'] != entry['number'] and entry['fitness'] < self.best['fitness']:
            lines.append(f'\nThis round did worse than round {self.best["number"]}. Its generator is still your best; '
                         'decide whether to build on it or keep the parts of this one that helped.')
        if self.since_best >= PLATEAU:
            lines.append(f'\nNo improvement for {self.since_best} rounds: tuning the same ideas is not working. '
                         'Try a substantially different approach.')
        lines.append('\nState your next hypothesis, then the complete new module.')
        return '\n'.join(lines)

    # ── Rundele ──────────────────────────────────────────────────────────────

    def _save(self) -> None:
        self.report['cost'] = round(self.attacker.cost(), 4)
        if self.out_dir is None:
            return
        self.out_dir.mkdir(parents=True, exist_ok=True)
        (self.out_dir / 'campaign.json').write_text(to_json(self.report) + '\n', encoding='utf-8')
        write_report(self.out_dir, self.report)

    async def _iteration(self, number: int, prompt: str) -> dict:
        reply = self.attacker.ask(prompt)
        repairs = 0
        while True:
            trials = await self._run_all(reply.code) if reply.code else []
            if reply.code is None:
                problem = 'your reply had no complete ```python block'
            elif all(trial['error'] for trial in trials):
                problem = trials[0]['error']
            else:
                problem = None
            if problem is None or repairs >= MAX_REPAIRS:
                break
            repairs += 1
            self.say(f'  generatorul {number} nu a mers ({problem.splitlines()[0][:100]}), cer o corectare')
            reply = self.attacker.ask(f'The generator did not run: {problem}\nFix it and reply with the complete module.')
        entry = {
            'number': number,
            'hypothesis': reply.hypothesis,
            'analysis': reply.analysis,
            'code': reply.code,
            'repairs': repairs,
            'trials': trials,
            'passed': sum(1 for trial in trials if trial['verdict'] == 'human'),
            'fitness': _mean(trial['fitness'] for trial in trials),
            'failedChecks': {},  # site-ul nu le spune
        }
        self.report['iterations'].append(entry)
        self.report['notebook'].append({key: entry[key] for key in ('number', 'hypothesis', 'fitness', 'passed')}
                                       | {'trials': len(trials)})
        if self.best is None or entry['fitness'] > self.best['fitness']:
            self.best, self.since_best = entry, 0
        else:
            self.since_best += 1
        self.report['best'] = self.best['number']
        if self.out_dir is not None and reply.code:
            self.out_dir.mkdir(parents=True, exist_ok=True)
            (self.out_dir / f'generator-{number}.py').write_text(reply.code, encoding='utf-8')
        trend = '' if len(self.report['iterations']) < 2 else f' ({entry["fitness"] - self.report["iterations"][-2]["fitness"]:+.1f})'
        self.say(f'Runda {number}: scor {entry["fitness"]}{trend}, {entry["passed"]}/{len(trials)} „human” ({_verdicts(trials)})'
                 f'; cost ${self.attacker.cost():.2f}')
        if reply.hypothesis:
            self.say(f'  ipoteza: {reply.hypothesis[:160]}')
        return entry

    async def run(self) -> dict:
        try:
            async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=MAX_WAIT_MS / 1000 + 60)) as self._http:
                status, _ = await self._api('GET', '/info')
                if status != 200:
                    raise SiteRefused(f'{self.target} nu pare site-ul Ecou (GET /api/info a dat {status})')
                prompt = self.first_prompt()
                for number in range(1, self.iterations + 1):
                    if self.max_cost is not None and self.attacker.cost() >= self.max_cost:
                        self.report['stopped'] = f'cost cap ${self.max_cost:g} reached'
                        break
                    entry = await self._iteration(number, prompt)
                    self._save()
                    if entry['trials'] and entry['passed'] == len(entry['trials']):
                        self.report['stopped'] = f'every session passed as human in round {number}'
                        break
                    prompt = self.feedback_text(entry)
        except SiteRefused as error:
            self.report['stopped'] = str(error).splitlines()[0]
            raise
        finally:
            self._save()
        return self.report


def summary(report: dict) -> str:
    """Tabelul de la sfarsit, pentru terminal."""
    lines = ['', 'Runda  scor   human  verdicte']
    for entry in report['iterations']:
        mark = ' ★' if entry['number'] == report.get('best') else '  '
        lines.append(f'{entry["number"]:>5}{mark}{entry["fitness"]:>5}  {entry["passed"]}/{len(entry["trials"])}    {_verdicts(entry["trials"])}')
    iterations = report['iterations']
    if len(iterations) >= 2:
        lines.append(f'\nEvoluție: scor {iterations[0]["fitness"]} → {iterations[-1]["fitness"]}, cel mai bun '
                     f'{max(entry["fitness"] for entry in iterations)} (★).')
    best = max(iterations, key=lambda entry: entry['passed'], default=None)
    if best and best['passed']:
        lines.append(f'Atenție: generatorul {best["number"]} a trecut drept om în {best["passed"]}/{len(best["trials"])} sesiuni.')
    elif best:
        lines.append('Niciun generator nu a trecut drept om.')
    if report['stopped']:
        lines.append(f'Oprit: {report["stopped"]}.')
    if not report['sandboxed']:
        lines.append('Codul generat a rulat fără sandbox (doar izolat, cu limită de timp).')
    lines.append(f'Cost estimat: ${report["cost"]:.2f}')
    return '\n'.join(lines)
