"""Citeste fisierul .env (in afara git) in variabilele de mediu."""

from __future__ import annotations

import os
from pathlib import Path


def load_env(path) -> list:
    """Pune KEY=valoare din `path` in os.environ. Ce e deja setat ramane; valorile goale
    sunt sarite. Intoarce cheile puse."""
    try:
        text = Path(path).read_text(encoding='utf-8-sig')
    except FileNotFoundError:
        return []
    loaded = []
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        if line.startswith('export '):
            line = line[len('export '):].lstrip()
        key, sep, value = line.partition('=')
        key, value = key.strip(), value.strip()
        if not sep or not key.isidentifier():
            continue
        if len(value) >= 2 and value[0] == value[-1] and value[0] in '"\'':
            value = value[1:-1]
        elif ' #' in value:
            value = value.split(' #', 1)[0].rstrip()
        if value and key not in os.environ:
            os.environ[key] = value
            loaded.append(key)
    return loaded
