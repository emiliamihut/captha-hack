import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { io as connect } from 'socket.io-client';
import { createApp } from '../server/app.js';
import { SEALED_EVENTS, VERSION, answerChallenge, generateDeviceKey, publicKeyOf } from '../shared/device-channel.js';
import { playMs } from '../shared/haptic.js';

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

  /**
   * Conectează un dispozitiv și așteaptă prima lui stare (cu codul de legare).
   * Implicit se declara si pregatit, ca un telefon pe care omul a atins "Pregateste vibratiile".
   *   keys        aceeasi pereche de chei = acelasi dispozitiv la reconectare
   *   enrollKey   cheia de inscriere; implicit cea a serverului (null = fara inscriere)
   * `states` si `messages` dau starile si mesajele probelor deja decriptate;
   * `stateFrames` si `frames` le dau asa cum au venit pe fir.
   * Daca serverul refuza dispozitivul, promisiunea e respinsa cu codul refuzului.
   */
  async function device(auth = {}, { ready = true, keys, enrollKey = app.config.deviceKey } = {}) {
    const pair = keys ?? (await generateDeviceKey());
    const client = socket({ role: 'device', v: VERSION, publicKey: await publicKeyOf(pair), name: 'Telefon de test', ...auth });
    const opened = new EventEmitter();
    let channel = null;
    client.on('device:challenge', async (challenge, ack) => {
      channel = await answerChallenge(pair, challenge, enrollKey);
      ack(channel.reply);
    });
    for (const event of SEALED_EVENTS) {
      client.on(event, async (frame) => opened.emit(event, await channel.open(event, frame)));
    }
    const states = inbox(opened, 'device:state');
    const messages = inbox(opened, 'probe');
    const frames = inbox(client, 'probe');
    const stateFrames = inbox(client, 'device:state');
    const first = await Promise.race([
      states.next(),
      new Promise((resolve, reject) => {
        client.on('device:refused', ({ error }) => reject(new Error(error)));
        client.on('connect_error', (error) => reject(error));
      }),
    ]);
    if (ready) await client.timeout(1000).emitWithAck('device:ready', {});
    return {
      socket: client,
      states,
      messages,
      frames,
      stateFrames,
      code: first.code,
      keys: pair,
      open: (frame, event = 'probe') => channel.open(event, frame),
    };
  }

  async function session(body) {
    const created = await api('POST', '/sessions', body);
    return created.body;
  }

  return { url, dataDir, config: app.config, enrollment: app.enrollment, api, socket, device, session };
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

/** Cate pulsuri are un tipar de vibratii, adica cifra pe care o simte omul. */
export function pulses(pattern) {
  return pattern.filter((ms, index) => index % 2 === 0 && ms > 0).length;
}

/**
 * Trece proba haptica ca un om: la fiecare cifra lasa vibratia sa se termine, apoi raspunde.
 * Timpul trece pe ceasul fals `clock` (dat la boot ca `now: () => clock.time`).
 * `answer(digit, step)` poate schimba raspunsul; implicit e cifra corecta.
 */
export async function passHaptic(app, sid, device, clock, answer = (digit) => digit) {
  const started = await app.api('POST', `/sessions/${sid}/probes/haptic/start`);
  if (started.status !== 200) throw new Error(`Proba nu a pornit: ${started.body.error}`);
  for (;;) {
    const { type, payload } = await device.messages.next();
    if (type !== 'play') throw new Error(`Așteptam „play”, a venit „${type}”.`);
    const digit = pulses(payload.pattern);
    clock.time += playMs(digit) + 400;
    const reply = await app.api('POST', `/sessions/${sid}/probes/haptic/submit`, { digit: answer(digit, payload.step) });
    if (reply.body.done) {
      assert.equal((await device.messages.next()).type, 'end');
      return reply.body;
    }
  }
}

const recording = async (shape) =>
  JSON.parse(await readFile(new URL(`./fixtures/ecou-${shape}.json`, import.meta.url), 'utf8'));

/**
 * O sesiune Ecou reala, desenata pe trackpad: doua figuri, fiecare de doua ori. Vine din
 * doua inregistrari ale aceleiasi persoane, puse una dupa alta.
 * Intoarce { payload, elapsedMs, rounds }: ce a trimis pagina, cat a trecut pe ceasul
 * serverului si ce s-a cerut. Cu `challenge` (cel primit la pornirea probei), se
 * deseneaza figurile cerute de server, din punctele de pornire alese de el.
 */
export async function humanSession(challenge, shapes = challenge?.rounds.map((round) => round.shape) ?? ['circle', 'star']) {
  const [first, second] = await Promise.all(shapes.map(recording));
  const later = first.elapsedMs + 400;
  const shift = (value) => (Array.isArray(value) ? value.map((time) => time + later) : value + later);
  const attempts = [
    ...first.payload.attempts,
    ...second.payload.attempts.map((attempt) => ({
      ...attempt, times: Object.fromEntries(Object.entries(attempt.times).map(([key, value]) => [key, shift(value)])),
    })),
  ].map((attempt, index) => {
    const start = challenge?.rounds[Math.floor(index / 2)].start;
    if (!start) return attempt;
    const [dx, dy] = [start[0] * attempt.board[2] - attempt.dot[0], start[1] * attempt.board[3] - attempt.dot[1]];
    return {
      ...attempt,
      dot: [attempt.dot[0] + dx, attempt.dot[1] + dy],
      points: attempt.points.map((point) => ({ ...point, x: point.x + dx, y: point.y + dy })),
      approach: attempt.approach.map(([x, y, ...rest]) => [x + dx, y + dy, ...rest]),
    };
  });
  return {
    payload: { ...first.payload, attempts },
    elapsedMs: later + second.elapsedMs,
    rounds: shapes.map((shape, index) => {
      const { dot, board } = attempts[index * 2];
      return { shape, start: [dot[0] / board[2], dot[1] / board[3]] };
    }),
  };
}

/** Patru desene calculate, cat cere proba Ecou: doua figuri, fiecare de doua ori. */
export const computed = () => Array.from({ length: 4 }, () => ({ points: circle() }));

/** Un traseu valid pentru Ecou: un cerc calculat, din `count` puncte. */
export function circle(count = 32, radius = 100) {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * 2 * Math.PI;
    return [300 + radius * Math.cos(angle), 200 + radius * Math.sin(angle), index * 16];
  });
}
