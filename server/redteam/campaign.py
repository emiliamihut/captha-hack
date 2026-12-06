"""Campania: atacatorul evolueaza de la o runda la alta.

La fiecare runda: o ipoteza si un generator, incercat pe cateva provocari noi. Fiecare
sesiune primeste un scor 0-100 (cate verificari trec si cat de grav e verdictul), ca
progresul sa se vada si inainte de primul "human". Atacatorul primeste inapoi
rezultatele, jurnalul tuturor ipotezelor de pana acum si cea mai buna runda; daca nu
mai progreseaza, e impins sa incerce altceva. O runda trecuta in intregime opreste
campania: asta e descoperirea.

Serverul e pornit aici, pe 127.0.0.1 si pe un folder temporar, cu un ceas fals:
asteptarea ceruta de generator trece pe ceas fara sa astepte si testul, ca la un
program rabdator.
"""

from __future__ import annotations

import json
import secrets
import tempfile
import time
from collections import Counter
from pathlib import Path
from typing import Optional

import aiohttp

from ..app import create_app
from ..shared import to_json
from ..store import iso_now
from .attacker import brief
from .report import compact
from .report import write as write_report
from .sandbox import run_generator, sandboxed

FEEDBACK = ('verdict', 'checks', 'source')
MAX_REPAIRS = 2
MAX_WAIT_MS = 170_000
# fara un scor nou mai bun atatea runde: atacatorul e impins sa schimbe abordarea
PLATEAU = 2
VERDICT_POINTS = {'human': 1.0, 'unclear': 0.5}


class Clock:
    def __init__(self):
        self.time = int(time.time() * 1000)

    def __call__(self) -> int:
        return self.time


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
    """0-100: 70% partea de verificari trecute (din cele care au judecat), 30% verdictul."""
    if trial.get('error') or trial.get('verdict') is None:
        return 0.0
    judged = [check for check in trial['checks'] if check.get('state') != 'none']
    share = sum(1 for check in judged if check.get('state') == 'human') / len(judged) if judged else 0.0
    return round(100 * (0.7 * share + 0.3 * VERDICT_POINTS.get(trial['verdict'], 0.0)), 1)


def _mean(values) -> float:
    values = list(values)
    return round(sum(values) / len(values), 1) if values else 0.0


def _where(check: dict) -> str:
    if 'attempt' in check:
        return f' [drawing {check["attempt"] + 1}]'
    if 'round' in check:
        return f' [shape {check["round"] + 1}]'
    return ''


def _failed_counts(trials: list) -> dict:
    counts = Counter()
    for trial in trials:
        counts.update({check['id'] for check in trial['checks'] if check.get('state') not in ('human', 'none')})
    return dict(counts.most_common())


def _sessions_text(trials: list, mode: str) -> list:
    lines = []
    for index, trial in enumerate(trials, 1):
        head = f'Session {index} (shapes: {", ".join(trial["shapes"]) or "?"}): '
        if trial['error']:
            lines.append(f'{head}error: {trial["error"]}')
            continue
        lines.append(f'{head}verdict {trial["verdict"]}' + ('' if mode == 'verdict' else f', score {trial["fitness"]}'))
        if mode == 'verdict':
            continue
        failed = [check for check in trial['checks'] if check.get('state') not in ('human', 'none')]
        unjudged = [check for check in trial['checks'] if check.get('state') == 'none']
        lines.append('  failed: ' + ('; '.join(f'{c["id"]} ({c.get("label", "")}) = {c["state"]}{_where(c)}' for c in failed) or 'none'))
        if unjudged:
            lines.append('  could not judge: ' + ', '.join(sorted({c['id'] for c in unjudged})))
    return lines


def notebook_text(entries: list, mode: str) -> list:
    """Jurnalul ipotezelor: ce a incercat atacatorul si ce a iesit."""
    lines = []
    for entry in entries:
        score = '' if mode == 'verdict' else f'score {entry["fitness"]}, '
        source = f'{entry["campaign"]} ' if entry.get('campaign') else ''
        lines.append(f'- {source}round {entry["number"]}: {entry.get("hypothesis") or "(no hypothesis stated)"} '
                     f'-> {score}{entry["passed"]}/{entry["trials"]} human')
    return lines


def latest_campaign(root: Path, feedback: str, exclude: Optional[Path] = None) -> Optional[dict]:
    """Cea mai noua campanie salvata cu acelasi feedback, cu cel putin o runda."""
    if not root.is_dir():
        return None
    for folder in sorted((path for path in root.iterdir() if path.is_dir()), reverse=True):
        if exclude is not None and folder.resolve() == Path(exclude).resolve():
            continue
        try:
            report = json.loads((folder / 'campaign.json').read_text(encoding='utf-8'))
        except (OSError, ValueError):
            continue
        if report.get('feedback') == feedback and report.get('iterations'):
            report['folder'] = folder.name
            return report
    return None


class Campaign:
    def __init__(self, attacker, *, iterations=6, trials=3, feedback='checks', out_dir=None, max_cost=None,
                 previous=None, say=print):
        if feedback not in FEEDBACK:
            raise ValueError(f'feedback is one of {FEEDBACK}')
        self.attacker = attacker
        self.iterations = iterations
        self.trials = trials
        self.feedback = feedback
        self.out_dir = Path(out_dir) if out_dir else None
        self.max_cost = max_cost
        self.previous = previous
        self.say = say
        self.clock = Clock()
        self.best = None  # runda cu cel mai mare scor de pana acum
        self.since_best = 0
        self.report = {
            'startedAt': iso_now(),
            'model': getattr(attacker, 'model', None),
            'feedback': feedback,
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

    # ── Server ───────────────────────────────────────────────────────────────

    async def _api(self, method: str, route: str, body=None):
        async with self._http.request(method, f'{self._base}/api{route}', json=body) as response:
            return response.status, await response.json()

    async def _trial(self, code: str) -> dict:
        status, session = await self._api('POST', '/sessions', {})
        sid = session['id']
        status, started = await self._api('POST', f'/sessions/{sid}/probes/ecou/start')
        challenge = started['challenge']
        trial = {'shapes': [asked['shape'] for asked in challenge['rounds']], 'verdict': None, 'checks': [], 'error': None}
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
        self.clock.time += wait
        status, reply = await self._api('POST', f'/sessions/{sid}/probes/ecou/submit', generated.output['payload'])
        if status != 200:
            trial['error'] = f'server answered {status}: {reply.get("message", reply.get("error"))}'
        else:
            trial['verdict'] = reply['result']['verdict']
            trial['checks'] = (reply.get('preview') or {}).get('checks') or []
        trial['fitness'] = fitness(trial)
        return trial

    async def _run_all(self, code: str) -> list:
        return [await self._trial(code) for _ in range(self.trials)]

    # ── Ce afla atacatorul ───────────────────────────────────────────────────

    def first_prompt(self) -> str:
        text = brief(self.feedback)
        if not self.previous:
            return text
        best = max(self.previous['iterations'], key=lambda entry: entry.get('fitness', 0))
        lines = [text, '', 'Previous campaigns already tried these ideas:',
                 *notebook_text(self.report['priorNotebook'], self.feedback)]
        if best.get('code'):
            score = '' if self.feedback == 'verdict' else f', score {best.get("fitness")}'
            lines += [f'Its best generator (round {best["number"]}{score}):', f'```python\n{best["code"]}```',
                      'Start from what you learned there; do not repeat ideas that did not help.']
        return '\n'.join(lines)

    def feedback_text(self, entry: dict) -> str:
        """Rezultatele rundei, jurnalul si, la nevoie, impingerea spre altceva."""
        mode = self.feedback
        lines = [f'Results of generator {entry["number"]}: {entry["passed"]} of {len(entry["trials"])} sessions judged human.']
        if mode != 'verdict':
            previous = self.report['iterations'][-2]['fitness'] if len(self.report['iterations']) > 1 else None
            change = '' if previous is None else f' (previous round {previous})'
            lines.append(f'Score {entry["fitness"]}/100{change}; best so far {self.best["fitness"]} in round {self.best["number"]}.')
        lines += _sessions_text(entry['trials'], mode)
        lines += ['', 'Lab notebook so far:', *notebook_text(self.report['notebook'], mode)]
        if self.best['number'] != entry['number'] and entry['fitness'] < self.best['fitness']:
            lines.append(f'\nThis round did worse than round {self.best["number"]}. Its generator is still your best; '
                         'decide whether to build on it or keep the parts of this one that helped.')
        if self.since_best >= PLATEAU:
            lines.append(f'\nNo improvement for {self.since_best} rounds: tuning the same ideas is not working. '
                         'Try a substantially different approach for the signals that still fail.')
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
            'failedChecks': _failed_counts(trials),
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
        verdicts = ', '.join(trial['verdict'] or 'eroare' for trial in trials) or 'niciun desen'
        trend = '' if len(self.report['iterations']) < 2 else f' ({entry["fitness"] - self.report["iterations"][-2]["fitness"]:+.1f})'
        self.say(f'Runda {number}: scor {entry["fitness"]}{trend}, {entry["passed"]}/{len(trials)} „human” ({verdicts})'
                 f'; cost ${self.attacker.cost():.2f}')
        if reply.hypothesis:
            self.say(f'  ipoteza: {reply.hypothesis[:160]}')
        return entry

    async def run(self) -> dict:
        data = tempfile.TemporaryDirectory(prefix='ecou-redteam-data-')
        app = create_app(data_dir=data.name, now=self.clock, production=False, log=lambda error: None)
        try:
            port = await app.start(port=0, host='127.0.0.1')
            self._base = f'http://127.0.0.1:{port}'
            async with aiohttp.ClientSession() as self._http:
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
        finally:
            self._save()
            await app.close()
            data.cleanup()
        return self.report


def summary(report: dict) -> str:
    """Tabelul de la sfarsit, pentru terminal."""
    lines = ['', 'Runda  scor   human  verificări picate cel mai des']
    for entry in report['iterations']:
        top = ', '.join(f'{name}×{count}' for name, count in list(entry['failedChecks'].items())[:5]) or '-'
        mark = ' ★' if entry['number'] == report.get('best') else '  '
        lines.append(f'{entry["number"]:>5}{mark}{entry["fitness"]:>5}  {entry["passed"]}/{len(entry["trials"])}    {top}')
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
