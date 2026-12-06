"""Ruleaza codul scris de model intr-un proces separat, cu limita de timp.

Pe macOS, sandbox-exec ii taie reteaua si scrierea in afara folderului lui. Pe alte
sisteme ruleaza doar izolat (-I) si cu limita de timp. In niciun caz nu primeste
variabilele de mediu ale noastre: cheia API nu ajunge la el.
"""

from __future__ import annotations

import asyncio
import json
import os
import shutil
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

TIMEOUT_S = 30
MAX_OUTPUT_BYTES = 32 * 1024 * 1024

# print() din generator merge in stderr, ca stdout sa ramana doar JSON-ul
RUNNER = '''
import json, random, sys
data = json.load(sys.stdin)
namespace = {"__name__": "generator"}
with open("generator.py", encoding="utf-8") as source:
    exec(compile(source.read(), "generator.py", "exec"), namespace)
real = sys.stdout
sys.stdout = sys.stderr
result = namespace["generate"](data["challenge"], random.Random(data["seed"]))
sys.stdout = real
json.dump(result, real)
'''


@dataclass
class Generated:
    output: Optional[dict]
    error: Optional[str]


def sandboxed() -> bool:
    return sys.platform == 'darwin' and shutil.which('sandbox-exec') is not None


def _profile(folder: str) -> str:
    return (
        '(version 1)(allow default)(deny network*)(deny file-write*)'
        f'(allow file-write* (subpath "{folder}") (literal "/dev/null"))'
    )


def _tail(data: bytes, size: int = 1500) -> str:
    text = data.decode('utf-8', 'replace').strip()
    return text if len(text) <= size else '...' + text[-size:]


async def run_generator(code: str, challenge: dict, seed: int, timeout: float = TIMEOUT_S) -> Generated:
    """generate(challenge, rng) din `code`, rulat separat. Intoarce ce a dat sau eroarea."""
    with tempfile.TemporaryDirectory(prefix='ecou-redteam-') as temp:
        folder = os.path.realpath(temp)
        Path(folder, 'generator.py').write_text(code, encoding='utf-8')
        Path(folder, 'runner.py').write_text(RUNNER, encoding='utf-8')
        command = [sys.executable, '-I', '-B', 'runner.py']
        if sandboxed():
            command = ['sandbox-exec', '-p', _profile(folder), *command]
        env = {'PATH': os.defpath}
        if os.name == 'nt':
            env['SYSTEMROOT'] = os.environ.get('SYSTEMROOT', '')
        process = await asyncio.create_subprocess_exec(
            *command, cwd=folder, env=env,
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        )
        sent = json.dumps({'challenge': challenge, 'seed': seed}).encode('utf-8')
        try:
            out, err = await asyncio.wait_for(process.communicate(sent), timeout)
        except asyncio.TimeoutError:
            process.kill()
            await process.wait()
            return Generated(None, f'generator did not finish within {timeout:g} s')
    if process.returncode != 0:
        return Generated(None, _tail(err) or f'generator exited with code {process.returncode}')
    if len(out) > MAX_OUTPUT_BYTES:
        return Generated(None, f'generator output is larger than {MAX_OUTPUT_BYTES // (1024 * 1024)} MB')
    try:
        result = json.loads(out)
    except ValueError:
        return Generated(None, 'generate() did not return a JSON-serializable value')
    if not isinstance(result, dict) or not isinstance(result.get('payload'), dict):
        return Generated(None, 'generate() must return {"payload": {...}, "wait_ms": int}')
    return Generated(result, None)
