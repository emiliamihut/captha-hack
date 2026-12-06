"""Dispozitivele inscrise: doar ele primesc cifrele probei haptice.

  data/devices.json   lista cheilor publice; o intrare stearsa = dispozitiv scos
  data/device-key     cheia de inscriere, facuta la prima pornire daca DEVICE_KEY lipseste

Lista se citeste la fiecare conectare, deci o schimbare nu cere repornire.
"""

from __future__ import annotations

import json
import os
import secrets
from pathlib import Path

from .store import iso_now

MAX_DEVICES = 200
MIN_KEY_LENGTH = 16


class Enrollment:
    def __init__(self, data_dir: Path, device_key: str = ''):
        self._data_dir = Path(data_dir)
        self._list_file = self._data_dir / 'devices.json'
        self._key_file = self._data_dir / 'device-key'
        # Cheia de inscriere: din DEVICE_KEY sau din data/device-key.
        self.key = device_key or self._load_key()
        # False = cheia din DEVICE_KEY e prea scurta ca sa reziste la ghicit.
        self.strong_key = not device_key or len(device_key) >= MIN_KEY_LENGTH

    def _write_private(self, file: Path, text: str) -> None:
        """Scrie fisierul intreg sau deloc, citibil doar de utilizatorul serverului."""
        self._data_dir.mkdir(parents=True, exist_ok=True)
        draft = file.with_name(f'{file.name}.{secrets.token_hex(4)}.tmp')
        descriptor = os.open(draft, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descriptor, 'w', encoding='utf-8') as out:
            out.write(text)
        os.replace(draft, file)

    def _load_key(self) -> str:
        try:
            saved = self._key_file.read_text(encoding='utf-8').strip()
            if len(saved) >= MIN_KEY_LENGTH:
                return saved
        except OSError:
            pass  # lipseste: o facem acum
        made = secrets.token_urlsafe(24)
        self._write_private(self._key_file, made + '\n')
        return made

    def _list(self) -> list:
        """Un fisier lipsa sau stricat inseamna niciun dispozitiv inscris."""
        try:
            saved = json.loads(self._list_file.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            return []
        return saved if isinstance(saved, list) else []

    def has(self, key) -> bool:
        return any(
            isinstance(item, dict) and item.get('id') == key.id and item.get('publicKey') == key.text
            for item in self._list()
        )

    def add(self, key, name: str) -> bool:
        """Intoarce False daca lista e plina."""
        devices = self._list()
        if len(devices) >= MAX_DEVICES:
            return False
        devices.append({'id': key.id, 'name': name, 'publicKey': key.text, 'enrolledAt': iso_now()})
        self._write_private(self._list_file, json.dumps(devices, ensure_ascii=False, indent=2) + '\n')
        return True

    def count(self) -> int:
        return len(self._list())
