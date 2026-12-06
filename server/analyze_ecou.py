"""Porneste motorul de analiza Ecou (server/ecou_analysis) intr-un proces separat.

Analiza unei runde dureaza si foloseste NumPy si SciPy: intr-un proces al ei nu tine
serverul pe loc si poate fi oprita daca nu se mai termina.
"""

from __future__ import annotations

import asyncio
import json
import os
import sys

from .config import ROOT
from .shared import to_json

TIMEOUT_S = 60
MAX_OUTPUT = 128 * 1024


async def _settle(stdin) -> None:
    """Un motor care iese inainte sa citeasca tot lasa o eroare de scriere: o luam de aici,
    altfel asyncio o trece in jurnal ca eroare nepreluata."""
    try:
        stdin.close()
        await asyncio.wait_for(stdin.wait_closed(), 1)
    except (OSError, asyncio.TimeoutError):
        pass


def _python() -> str:
    """Interpretorul motorului: ECOU_PYTHON, apoi mediul propriu al motorului (daca cineva
    si l-a facut in server/ecou_analysis/.venv), apoi cel cu care merge serverul."""
    chosen = os.environ.get('ECOU_PYTHON')
    if chosen:
        return chosen
    own = ROOT / 'server' / 'ecou_analysis' / '.venv'
    own = own / 'Scripts' / 'python.exe' if os.name == 'nt' else own / 'bin' / 'python'
    return str(own) if own.exists() else sys.executable


async def analyze_ecou(record: dict) -> dict:
    """Trimite o runda (aceeasi figura desenata de doua ori) motorului si ii intoarce raspunsul."""
    python = _python()
    args = ['-m', 'server.ecou_analysis']
    if os.environ.get('ECOU_REFERENCE'):
        args += ['--reference', os.environ['ECOU_REFERENCE']]

    child = await asyncio.create_subprocess_exec(
        python, *args, cwd=str(ROOT),
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
    )
    try:
        stdout, stderr = await asyncio.wait_for(child.communicate(to_json(record).encode('utf-8')), TIMEOUT_S)
    except asyncio.TimeoutError:
        raise RuntimeError(f'Analiza Ecou a depășit limita de {TIMEOUT_S} de secunde.') from None
    finally:
        if child.returncode is None:
            child.kill()
            await child.wait()
        await _settle(child.stdin)
    if child.returncode != 0:
        raise RuntimeError(f'Motorul Ecou a ieșit cu codul {child.returncode}: {stderr.decode("utf-8", "replace").strip()[-400:]}')
    if len(stdout) > MAX_OUTPUT:
        raise RuntimeError('Răspunsul motorului Ecou e prea mare.')
    analysis = json.loads(stdout)
    if not isinstance(analysis, dict) or analysis.get('verdict') not in ('human', 'unclear') or not analysis.get('metrics'):
        raise RuntimeError('Răspuns invalid de la motorul Ecou.')
    return analysis
