"""Salveaza date pe disc, in folderul data/ (care nu intra in git)."""

from __future__ import annotations

import asyncio
import re
import secrets
from datetime import datetime, timezone
from pathlib import Path

from .shared import to_json


def iso_now(ms=None) -> str:
    """Ora in formatul ISO cu milisecunde, ca toISOString din JavaScript."""
    moment = datetime.now(timezone.utc) if ms is None else datetime.fromtimestamp(ms / 1000, timezone.utc)
    return moment.isoformat(timespec='milliseconds').replace('+00:00', 'Z')


class Store:
    def __init__(self, data_dir: Path):
        self.data_dir = Path(data_dir)

    def _write(self, kind: str, record) -> str:
        folder = self.data_dir / kind
        folder.mkdir(parents=True, exist_ok=True)
        stamp = re.sub(r'[:.]', '-', iso_now())
        file = folder / f'{stamp}-{secrets.token_hex(3)}.json'
        with open(file, 'x', encoding='utf-8') as out:  # 'x': nu scrie peste un fisier existent
            out.write(to_json(record) + '\n')
        return str(file)

    async def save(self, kind: str, record) -> str:
        """Scrie o inregistrare in data/<kind>/<data>-<id>.json si intoarce calea fisierului."""
        if not re.fullmatch(r'[a-z0-9-]{1,40}', kind):
            raise ValueError(f'Nume de folder nepermis: {kind}')
        return await asyncio.get_running_loop().run_in_executor(None, self._write, kind, record)

    def log_result(self, entry) -> None:
        """Adauga o linie in data/results.jsonl: cate un verdict de proba pe rand."""
        self.data_dir.mkdir(parents=True, exist_ok=True)
        with open(self.data_dir / 'results.jsonl', 'a', encoding='utf-8') as out:
            out.write(to_json(entry) + '\n')
