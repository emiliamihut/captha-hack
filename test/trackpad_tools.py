"""Unelte comune testelor de trackpad: helperul din terminal si aplicatia helper."""

from __future__ import annotations

import asyncio
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path
from types import SimpleNamespace

import aiohttp

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / 'node_modules' / '.cache' / 'esti-uman'
PLAYER_SOURCE = ROOT / 'helpers' / 'trackpad' / 'player.swift'
# playerul compilat pentru teste (-D DRYRUN): face toata criptografia, dar scrie tiparul pe
# stderr in loc sa miste trackpadul
DRY_PLAYER = CACHE / 'trackpad-player-dryrun'
BUILD_MS = 240_000  # prima pornire compileaza
HELPER_APP = re.search(r"HELPER_APP = '([^']+)'", (ROOT / 'shared' / 'local-helper.js').read_text(encoding='utf-8')).group(1)
NODE = shutil.which('node')
_NO_BODY = object()


def _can_build() -> bool:
    if sys.platform != 'darwin' or not shutil.which('swiftc'):
        return False
    return subprocess.run(['swiftc', '--version'], capture_output=True).returncode == 0


SKIP_SWIFT = None if _can_build() else 'are nevoie de macOS cu swiftc'
# helperul din terminal e scris pentru Node si are nevoie de clientul socket.io
SKIP_HELPER = SKIP_SWIFT or (None if NODE and (ROOT / 'node_modules' / 'socket.io-client').is_dir() else 'are nevoie de Node și de npm install')


def build_swift(output: Path, sources: list, flags=()) -> None:
    """Compileaza `sources` in `output`, daca lipseste sau e mai vechi decat ele."""
    if output.exists() and all(Path(file).stat().st_mtime <= output.stat().st_mtime for file in sources):
        return
    output.parent.mkdir(parents=True, exist_ok=True)
    draft = output.with_name(f'{output.name}.{os.getpid()}.tmp')  # fisierul apare intreg
    subprocess.run(['swiftc', '-O', *flags, *map(str, sources), '-o', str(draft)], check=True)
    draft.replace(output)


async def build_dry_player() -> None:
    await asyncio.to_thread(build_swift, DRY_PLAYER, [PLAYER_SOURCE], ['-D', 'DRYRUN'])


class Lines:
    """Liniile unui flux, cu asteptare dupa urmatoarea care se potriveste."""

    def __init__(self, stream):
        self.seen = []
        self._cursor = 0
        self._wake = asyncio.Event()
        self._reader = asyncio.ensure_future(self._read(stream))

    async def _read(self, stream) -> None:
        while True:
            line = await stream.readline()
            if not line:
                break
            self.seen.append(line.decode('utf-8', 'replace').rstrip('\r\n'))
            self._wake.set()

    async def find(self, pattern: str, ms: int = 5000):
        """Urmatoarea linie care se potriveste cu `pattern`, ca re.Match."""
        until = time.monotonic() + ms / 1000
        while True:
            while self._cursor < len(self.seen):
                match = re.search(pattern, self.seen[self._cursor])
                self._cursor += 1
                if match:
                    return match
            left = until - time.monotonic()
            if left <= 0:
                seen = '\n'.join(self.seen)
                raise AssertionError(f'Nicio linie {pattern} în {ms} ms. Am văzut:\n{seen}')
            self._wake.clear()
            try:
                await asyncio.wait_for(self._wake.wait(), left)
            except asyncio.TimeoutError:
                pass


class Run:
    """Un program pornit de test, cu ce a scris."""

    def __init__(self, process):
        self.process = process
        self.out = Lines(process.stdout)
        self.err = Lines(process.stderr)

    async def exited(self, ms: int = 10_000) -> int:
        return await asyncio.wait_for(self.process.wait(), ms / 1000)

    def tell(self, command: dict) -> None:
        """O comanda pe stdin, ca linie JSON."""
        self.process.stdin.write((json.dumps(command) + '\n').encode('utf-8'))


def free_port() -> int:
    """Un port liber pe acest calculator."""
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        return probe.getsockname()[1]


def folder(parent: Path, name: str) -> str:
    path = parent / name
    path.mkdir()
    return str(path)


async def ask_helper(port: int, method: str, route: str, origin=None, host=None, body=_NO_BODY) -> SimpleNamespace:
    """O cerere catre helper, cu antetele pe care le-ar pune un browser. → status, headers, body"""
    headers = {}
    if origin:
        headers['Origin'] = origin
    if host:
        headers['Host'] = host
    data = None
    if body is not _NO_BODY:
        headers['Content-Type'] = 'application/json'
        data = json.dumps(body)
    async with aiohttp.ClientSession() as http:
        async with http.request(method, f'http://127.0.0.1:{port}{route}', headers=headers, data=data) as response:
            text = await response.text()
            return SimpleNamespace(status=response.status, headers=response.headers, body=json.loads(text) if text else None)
