import { io } from '/socket.io/socket.io.esm.min.js';

// Legatura paginilor cu serverul.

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

export async function newSession() {
  return remember(await call('POST', '/sessions', { previous: sessionId() ?? undefined }));
}

export const pairDevice = (code) => call('POST', sessionRoute('/device'), { code });

export const releaseDevice = () => call('DELETE', sessionRoute('/device'));

export const createPairLink = () => call('POST', sessionRoute('/pair-link'));

export const issueToken = (returnUrl) => call('POST', sessionRoute('/token'), { returnUrl });

export const getInfo = () => call('GET', '/info');

export const startProbe = (probe) => call('POST', sessionRoute(`/probes/${probe}/start`));

export const submitProbe = (probe, payload) => call('POST', sessionRoute(`/probes/${probe}/submit`), payload);

let socket = null;

function live() {
  socket ??= io({ auth: (send) => send({ role: 'page', sessionId: sessionId() }) });
  return socket;
}

// dupa o sesiune noua: legatura trece pe ea, fara reincarcare
export function followSession() {
  if (socket) socket.disconnect().connect();
}

export function onSessionChange(handler) {
  live().on('session:update', handler);
}

export function onProbeMessage(probe, handler) {
  live().on('probe', (message) => {
    if (message.probe === probe) handler(message.type, message.payload);
  });
}
