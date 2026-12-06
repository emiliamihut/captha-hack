"""Campania: la fiecare runda atacatorul da un generator, generatorul e incercat pe
cateva provocari noi, iar rezultatele ii sunt trimise pentru runda urmatoare.

Serverul e pornit aici, pe 127.0.0.1 si pe un folder temporar, cu un ceas fals:
asteptarea ceruta de generator trece pe ceas fara sa astepte si testul, ca la un
program rabdator.
"""

from __future__ import annotations

import secrets
import tempfile
import time
from collections import Counter
from pathlib import Path

import aiohttp

from ..app import create_app
from ..shared import to_json
from ..store import iso_now
from .attacker import brief
from .sandbox import run_generator, sandboxed

FEEDBACK = ('verdict', 'checks', 'source')
MAX_REPAIRS = 2
MAX_WAIT_MS = 170_000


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


def _where(check: dict) -> str:
    if 'attempt' in check:
        return f' [drawing {check["attempt"] + 1}]'
    if 'round' in check:
        return f' [round {check["round"] + 1}]'
    return ''


def feedback_text(number: int, trials: list, mode: str) -> str:
    """Ce afla atacatorul despre runda `number`."""
    passed = sum(1 for trial in trials if trial['verdict'] == 'human')
    lines = [f'Results of generator {number}: {passed} of {len(trials)} sessions judged human.']
    for index, trial in enumerate(trials, 1):
        head = f'Session {index} (shapes: {", ".join(trial["shapes"]) or "?"}): '
        if trial['error']:
            lines.append(f'{head}error: {trial["error"]}')
            continue
        lines.append(f'{head}verdict {trial["verdict"]}')
        if mode == 'verdict':
            continue
        failed = [check for check in trial['checks'] if check.get('state') not in ('human', 'none')]
        unjudged = [check for check in trial['checks'] if check.get('state') == 'none']
        lines.append('  failed: ' + ('; '.join(f'{c["id"]} ({c.get("label", "")}) = {c["state"]}{_where(c)}' for c in failed) or 'none'))
        if unjudged:
            lines.append('  could not judge: ' + ', '.join(sorted({c['id'] for c in unjudged})))
    lines.append('Improve the generator. Reply with your analysis and the complete new module.')
    return '\n'.join(lines)


def _failed_counts(trials: list) -> dict:
    counts = Counter()
    for trial in trials:
        counts.update({check['id'] for check in trial['checks'] if check.get('state') not in ('human', 'none')})
    return dict(counts.most_common())


class Campaign:
    def __init__(self, attacker, *, iterations=4, trials=3, feedback='checks', out_dir=None, max_cost=None, say=print):
        if feedback not in FEEDBACK:
            raise ValueError(f'feedback is one of {FEEDBACK}')
        self.attacker = attacker
        self.iterations = iterations
        self.trials = trials
        self.feedback = feedback
        self.out_dir = Path(out_dir) if out_dir else None
        self.max_cost = max_cost
        self.say = say
        self.clock = Clock()
        self.report = {
            'startedAt': iso_now(),
            'model': getattr(attacker, 'model', None),
            'feedback': feedback,
            'trialsPerIteration': trials,
            'sandboxed': sandboxed(),
            'iterations': [],
            'cost': 0.0,
            'stopped': None,
        }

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
            return trial
        wait = _wait_of(generated.output)
        trial['waitMs'] = wait
        self.clock.time += wait
        status, reply = await self._api('POST', f'/sessions/{sid}/probes/ecou/submit', generated.output['payload'])
        if status != 200:
            trial['error'] = f'server answered {status}: {reply.get("message", reply.get("error"))}'
            return trial
        trial['verdict'] = reply['result']['verdict']
        trial['checks'] = (reply.get('preview') or {}).get('checks') or []
        return trial

    async def _run_all(self, code: str) -> list:
        return [await self._trial(code) for _ in range(self.trials)]

    def _save(self) -> None:
        self.report['cost'] = round(self.attacker.cost(), 4)
        if self.out_dir is None:
            return
        self.out_dir.mkdir(parents=True, exist_ok=True)
        (self.out_dir / 'campaign.json').write_text(to_json(self.report) + '\n', encoding='utf-8')

    async def _iteration(self, number: int, prompt: str) -> list:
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
            'analysis': reply.analysis,
            'code': reply.code,
            'repairs': repairs,
            'trials': trials,
            'passed': sum(1 for trial in trials if trial['verdict'] == 'human'),
            'failedChecks': _failed_counts(trials),
        }
        self.report['iterations'].append(entry)
        if self.out_dir is not None and reply.code:
            self.out_dir.mkdir(parents=True, exist_ok=True)
            (self.out_dir / f'generator-{number}.py').write_text(reply.code, encoding='utf-8')
        verdicts = ', '.join(trial['verdict'] or 'eroare' for trial in trials) or 'niciun desen'
        self.say(f'Runda {number}: {entry["passed"]}/{len(trials)} „human” ({verdicts}); cost până acum ${self.attacker.cost():.2f}')
        return trials

    async def run(self) -> dict:
        data = tempfile.TemporaryDirectory(prefix='ecou-redteam-data-')
        app = create_app(data_dir=data.name, now=self.clock, production=False, log=lambda error: None)
        try:
            port = await app.start(port=0, host='127.0.0.1')
            self._base = f'http://127.0.0.1:{port}'
            async with aiohttp.ClientSession() as self._http:
                prompt = brief(self.feedback)
                for number in range(1, self.iterations + 1):
                    if self.max_cost is not None and self.attacker.cost() >= self.max_cost:
                        self.report['stopped'] = f'cost cap ${self.max_cost:g} reached'
                        break
                    trials = await self._iteration(number, prompt)
                    self._save()
                    prompt = feedback_text(number, trials, self.feedback)
        finally:
            self._save()
            await app.close()
            data.cleanup()
        return self.report


def summary(report: dict) -> str:
    """Tabelul de la sfarsit, pentru terminal."""
    lines = ['', 'Runda  human  verificări picate cel mai des']
    for entry in report['iterations']:
        top = ', '.join(f'{name}×{count}' for name, count in list(entry['failedChecks'].items())[:6]) or '-'
        lines.append(f'{entry["number"]:>5}  {entry["passed"]}/{len(entry["trials"])}    {top}')
    best = max(report['iterations'], key=lambda entry: entry['passed'], default=None)
    if best and best['passed']:
        lines.append(f'\nAtenție: generatorul {best["number"]} a trecut drept om în {best["passed"]}/{len(best["trials"])} sesiuni.')
    elif best:
        lines.append('\nNiciun generator nu a trecut drept om.')
    if report['stopped']:
        lines.append(f'Oprit: {report["stopped"]}.')
    if not report['sandboxed']:
        lines.append('Codul generat a rulat fără sandbox (doar izolat, cu limită de timp).')
    lines.append(f'Cost estimat: ${report["cost"]:.2f}')
    return '\n'.join(lines)
