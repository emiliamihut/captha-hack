import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { io as connect } from 'socket.io-client';
import { createApp } from '../server/app.js';

/** Pornește serviciul pe un port liber, cu date într-un folder temporar. */
export async function boot(t, overrides = {}) {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'esti-uman-'));
  const app = createApp({ dataDir, log: () => {}, ...overrides });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  const sockets = [];

  t.after(async () => {
    for (const socket of sockets) socket.close();
    await app.close();
    await rm(dataDir, { recursive: true, force: true });
  });

  async function api(method, route, body) {
    const response = await fetch(`${url}/api${route}`, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }

  function socket(auth) {
    const client = connect(url, { auth, transports: ['websocket'], reconnection: false });
    sockets.push(client);
    return client;
  }

  /** Conectează un dispozitiv și așteaptă prima lui stare (cu codul de legare). */
  async function device(auth = {}) {
    const client = socket({ role: 'device', token: randomBytes(24).toString('hex'), name: 'Telefon de test', ...auth });
    const states = inbox(client, 'device:state');
    const messages = inbox(client, 'probe');
    const first = await states.next();
    return { socket: client, states, messages, code: first.code };
  }

  async function session(body) {
    const created = await api('POST', '/sessions', body);
    return created.body;
  }

  return { url, dataDir, config: app.config, api, socket, device, session };
}

/** Strânge evenimentele unui socket, ca testul să le poată aștepta pe rând. */
export function inbox(socket, event) {
  const items = [];
  const waiting = [];
  socket.on(event, (payload) => {
    const resolve = waiting.shift();
    if (resolve) resolve(payload);
    else items.push(payload);
  });
  return {
    count: () => items.length,
    next(ms = 1000) {
      if (items.length > 0) return Promise.resolve(items.shift());
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Niciun „${event}” în ${ms} ms.`)), ms);
        waiting.push((payload) => {
          clearTimeout(timer);
          resolve(payload);
        });
      });
    },
  };
}

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Un traseu valid pentru Ecou: un cerc din `count` puncte. */
export function circle(count = 32, radius = 100) {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * 2 * Math.PI;
    return [300 + radius * Math.cos(angle), 200 + radius * Math.sin(angle), index * 16];
  });
}
