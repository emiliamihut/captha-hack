"""Tokenuri de verificare: dovada pe care pagina o duce site-ului, iar site-ul o
confirma la /api/siteverify. Un token se poate folosi o singura data."""

from __future__ import annotations

import secrets


class Tokens:
    def __init__(self, config):
        self._config = config
        self._tokens = {}  # token -> (statement, expires_at)

    def issue(self, statement: dict) -> dict:
        time = self._config.now()
        for token in [token for token, (_, expires_at) in self._tokens.items() if expires_at <= time]:
            del self._tokens[token]
        token = secrets.token_urlsafe(24)
        expires_at = time + self._config.token_ttl_ms
        self._tokens[token] = (statement, expires_at)
        return {'token': token, 'expiresAt': expires_at}

    def redeem(self, token) -> dict:
        entry = self._tokens.pop(token, None) if isinstance(token, str) else None
        if entry is None:
            return {'success': False, 'error': 'invalid_or_used_token'}
        statement, expires_at = entry
        if expires_at <= self._config.now():
            return {'success': False, 'error': 'expired_token'}
        return {'success': True, **statement}
