import { io } from '/socket.io/socket.io.esm.min.js';

// Legătura paginilor cu serverul: sesiunea, probele și canalul în timp real.

const SESSION_KEY = 'esti-uman.session';

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call(method, route, body) {
  let response;
  try {
    response = await fetch(`/api${route}`, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'offline', 'Serverul nu răspunde.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, data?.error ?? 'error', data?.message ?? `Eroare ${response.status}.`);
  }
  return data;
}

const sessionId = () => sessionStorage.getItem(SESSION_KEY);
const sessionRoute = (rest = '') => `/sessions/${encodeURIComponent(sessionId())}${rest}`;

function remember(session) {
  sessionStorage.setItem(SESSION_KEY, session.id);
  return session;
}

// ── Sesiune ──────────────────────────────────────────────────────────────────

/** Sesiunea acestui tab. Dacă lipsește sau a expirat, serverul face una nouă. */
export async function loadSession() {
  return (await existingSession()) ?? newSession();
}

export async function existingSession() {
  if (!sessionId()) return null;
  try {
    return await call('GET', sessionRoute());
  } catch (error) {
    if (error.status !== 404) throw error;
    return null;
  }
}

/** Sesiune nouă. Dispozitivul legat de cea veche trece la cea nouă. */
export async function newSession() {
  return remember(await call('POST', '/sessions', { previous: sessionId() ?? undefined }));
}

export const pairDevice = (code) => call('POST', sessionRoute('/device'), { code });

/** Desface dispozitivul legat, ca sa poata fi legat altul. */
export const releaseDevice = () => call('DELETE', sessionRoute('/device'));

/** → { token, ttlMs }: tokenul din QR, cu care telefonul se leaga singur. */
export const createPairLink = () => call('POST', sessionRoute('/pair-link'));

/** Tokenul pe care pagina îl duce site-ului care a cerut verificarea. */
export const issueToken = (returnUrl) => call('POST', sessionRoute('/token'), { returnUrl });

export const getInfo = () => call('GET', '/info');

// ── Probe ────────────────────────────────────────────────────────────────────

/** → { challenge, deadline, attemptsLeft, inconclusiveAttemptsLeft } */
export const startProbe = (probe) => call('POST', sessionRoute(`/probes/${probe}/start`));

/** → { done: false, challenge, … } sau { done: true, result, attemptsLeft, inconclusiveAttemptsLeft } */
export const submitProbe = (probe, payload) => call('POST', sessionRoute(`/probes/${probe}/submit`), payload);

// ── Timp real ────────────────────────────────────────────────────────────────

let socket = null;

function live() {
  socket ??= io({ auth: (send) => send({ role: 'page', sessionId: sessionId() }) });
  return socket;
}

/** `handler()` e chemat când se schimbă ceva în sesiune: dispozitiv legat, verdict nou. */
export function onSessionChange(handler) {
  live().on('session:update', handler);
}

/** `handler(type, payload)` primește mesajele trimise de probă cu ctx.sendToPage. */
export function onProbeMessage(probe, handler) {
  live().on('probe', (message) => {
    if (message.probe === probe) handler(message.type, message.payload);
  });
}
