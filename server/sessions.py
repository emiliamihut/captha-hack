"""Sesiunile traiesc doar in memorie: o repornire a serverului le sterge."""

from __future__ import annotations

import secrets

from .errors import HttpError


class Session:
    def __init__(self, expires_at: int):
        # Id-ul e si cheia sesiunii: cine il stie poate juca probele in numele ei.
        self.id = secrets.token_urlsafe(16)
        self.expires_at = expires_at
        self.device_id = None
        self.client = None  # adresa de la care a fost ceruta sesiunea
        self.pair_tries = 0
        self.token_issued = False
        self.probes = {}  # id-ul probei -> starea ei (runner.ProbeState)


class Sessions:
    def __init__(self, config):
        self._config = config
        self._sessions = {}
        self._remove_listeners = []

    def __len__(self) -> int:
        return len(self._sessions)

    def _remove(self, session: Session) -> None:
        self._sessions.pop(session.id, None)
        for listener in self._remove_listeners:
            listener(session)

    def sweep(self) -> None:
        """Sterge sesiunile expirate."""
        time = self._config.now()
        for session in list(self._sessions.values()):
            if session.expires_at <= time:
                self._remove(session)

    def create(self) -> Session:
        self.sweep()
        if len(self._sessions) >= self._config.max_sessions:
            raise HttpError(503, 'server_full', 'Serverul are prea multe sesiuni deschise.')
        session = Session(self._config.now() + self._config.session_ttl_ms)
        self._sessions[session.id] = session
        return session

    def get(self, session_id):
        session = self._sessions.get(session_id) if isinstance(session_id, str) else None
        if session is None:
            return None
        if session.expires_at <= self._config.now():
            self._remove(session)
            return None
        return session

    def on_remove(self, listener) -> None:
        """listener(session) e chemat cand o sesiune expira."""
        self._remove_listeners.append(listener)
