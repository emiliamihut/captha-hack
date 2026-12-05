import { randomBytes } from 'node:crypto';
import { HttpError } from './errors.js';

/** Sesiunile trăiesc doar în memorie: o repornire a serverului le șterge. */
export function createSessions({ sessionTtlMs, maxSessions, now }) {
  const sessions = new Map();
  const removeListeners = [];

  function remove(session) {
    sessions.delete(session.id);
    for (const listener of removeListeners) listener(session);
  }

  /** Șterge sesiunile expirate. */
  function sweep() {
    const time = now();
    for (const session of [...sessions.values()]) {
      if (session.expiresAt <= time) remove(session);
    }
  }

  function create() {
    sweep();
    if (sessions.size >= maxSessions) {
      throw new HttpError(503, 'server_full', 'Serverul are prea multe sesiuni deschise.');
    }
    const session = {
      // Id-ul e și cheia sesiunii: cine îl știe poate juca probele în numele ei.
      id: randomBytes(16).toString('base64url'),
      expiresAt: now() + sessionTtlMs,
      deviceId: null,
      pairTries: 0,
      tokenIssued: false,
      probes: new Map(), // id-ul probei → { attempts, run, result }
    };
    sessions.set(session.id, session);
    return session;
  }

  function get(id) {
    const session = typeof id === 'string' ? sessions.get(id) : undefined;
    if (!session) return undefined;
    if (session.expiresAt <= now()) {
      remove(session);
      return undefined;
    }
    return session;
  }

  return {
    create,
    get,
    sweep,
    /** `listener(session)` e chemat când o sesiune expiră. */
    onRemove: (listener) => removeListeners.push(listener),
  };
}
