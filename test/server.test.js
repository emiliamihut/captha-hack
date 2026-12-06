import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { HttpError } from '../server/errors.js';
import { VERSION, generateDeviceKey, publicKeyOf } from '../shared/device-channel.js';
import { combineVerdicts } from '../shared/verdict.js';
import { boot, circle, computed, humanSession, wait } from './helpers.js';

/** Leagă un dispozitiv nou de sesiune. */
async function pair(app, sid) {
  const device = await app.device();
  const paired = await app.api('POST', `/sessions/${sid}/device`, { code: device.code });
  assert.equal(paired.status, 200);
  return device;
}

test('verdictul sesiunii: un „bot” decide, altfel ajunge un „human”', () => {
  assert.equal(combineVerdicts([]), 'pending');
  assert.equal(combineVerdicts(['unclear']), 'unclear');
  assert.equal(combineVerdicts(['unclear', 'human']), 'human');
  assert.equal(combineVerdicts(['human', 'bot']), 'bot');
});

test('o sesiune nouă listează probele, fără verdict și fără secrete', async (t) => {
  const app = await boot(t);
  const created = await app.api('POST', '/sessions');
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.probes.map((probe) => probe.id), ['haptic', 'ecou', 'brightness']);
  assert.equal(created.body.verdict, 'pending');
  assert.equal(created.body.device, null);
  assert.ok(created.body.probes.every((probe) => probe.status === 'idle' && probe.result === null));

  const read = await app.api('GET', `/sessions/${created.body.id}`);
  assert.deepEqual(read.body, created.body);
  assert.equal((await app.api('GET', '/sessions/nu-exista')).status, 404);
});

test('ecou: pornire, trimitere, salvare pe disc și verdict', async (t) => {
  const clock = { time: Date.now() };
  const app = await boot(t, { now: () => clock.time });
  const { id } = await app.session();

  const started = await app.api('POST', `/sessions/${id}/probes/ecou/start`);
  assert.equal(started.status, 200);
  // două figuri diferite, fiecare de desenat de două ori, din alt punct
  const { rounds } = started.body.challenge;
  assert.equal(started.body.challenge.attempts, 2);
  assert.equal(rounds.length, 2);
  assert.notEqual(rounds[0].shape, rounds[1].shape);
  assert.notDeepEqual(rounds[0].start, rounds[1].start);
  for (const round of rounds) assert.deepEqual(Object.keys(round).sort(), ['prompt', 'shape', 'start']);
  assert.equal(started.body.attemptsLeft, 4);

  clock.time += 5000; // cât i-a luat omului să deseneze
  const sent = await app.api('POST', `/sessions/${id}/probes/ecou/submit`, {
    kind: 'test',
    device: 'mouse',
    attempts: [{ points: circle(), pointerType: 'mouse', trusted: true }, { points: circle(40, 104) }, { points: circle() }, { points: circle() }],
  });
  assert.equal(sent.status, 200);
  assert.equal(sent.body.done, true);
  // cercuri calculate, parcurse cu viteză egală: nu le-a desenat o mână
  assert.equal(sent.body.result.verdict, 'bot');
  assert.equal(sent.body.result.score, null);
  assert.equal(sent.body.result.details.metrics, undefined);

  const files = await readdir(path.join(app.dataDir, 'ecou'));
  assert.equal(files.length, 1);
  const saved = JSON.parse(await readFile(path.join(app.dataDir, 'ecou', files[0]), 'utf8'));
  assert.equal(saved.kind, 'test');
  assert.deepEqual(saved.challenge.rounds, rounds.map(({ shape, start }) => ({ shape, start })));
  assert.equal(saved.attempts.length, 4);
  assert.deepEqual(saved.attempts[1], { points: circle(40, 104), pointerType: 'unknown', trusted: false });

  const view = (await app.api('GET', `/sessions/${id}`)).body;
  assert.equal(view.verdict, 'bot');
  assert.equal(view.probes.find((probe) => probe.id === 'ecou').status, 'done');

  // Proba s-a închis: al doilea răspuns nu mai e primit.
  const again = await app.api('POST', `/sessions/${id}/probes/ecou/submit`, { attempts: [] });
  assert.equal(again.status, 409);
  assert.equal(again.body.error, 'no_active_run');
});

test('ecou: date greșite ca formă → 400, iar proba rămâne pornită', async (t) => {
  const app = await boot(t);
  const { id } = await app.session();
  await app.api('POST', `/sessions/${id}/probes/ecou/start`);

  for (const body of [
    {},
    // doar două desene, cum cerea proba înainte, sau unul în plus
    { attempts: computed().slice(0, 2) },
    { attempts: [...computed(), { points: circle() }] },
    { attempts: [...computed().slice(0, 3), { points: [[1, 2, 3]] }] },
    { attempts: [...computed().slice(0, 3), { points: circle().map(([x, y]) => [x, y, 'acum']) }] },
  ]) {
    const refused = await app.api('POST', `/sessions/${id}/probes/ecou/submit`, body);
    assert.equal(refused.status, 400);
    assert.equal(refused.body.error, 'bad_payload');
  }

  const accepted = await app.api('POST', `/sessions/${id}/probes/ecou/submit`, { attempts: computed() });
  assert.equal(accepted.status, 200);
});

test('ecou: datele de urmărire sunt păstrate, iar cele cu formă greșită sunt lăsate deoparte', async (t) => {
  const app = await boot(t);
  const { id } = await app.session();
  await app.api('POST', `/sessions/${id}/probes/ecou/start`);

  const points = circle().map(([x, y, t]) => ({ x, y, t, type: 'pointermove', pressure: 0.5 }));
  const column = points.map((_, index) => index);
  const buttons = points.map(() => 1);
  const tracked = {
    points, pointerType: 'mouse', trusted: true, reactionTime: 640,
    channels: { raw: column, buttons, twist: [1, 2], necunoscut: column },
    board: [10, 20, 480, 300], dot: [120, 90],
    mode: 'toggle', times: { ready: 5, down: 645, up: 1141, click: [400, 480], stop: 1300 },
    approach: [[100, 80, -32, 0], [119, 90, -16, 0]], approachType: 'mouse',
    misses: [[40, -30, 300]], discarded: { cancel: 1, short: 0 }, extraPointers: 0,
  };
  const sent = await app.api('POST', `/sessions/${id}/probes/ecou/submit`, {
    v: 2,
    device: 'mouse',
    env: { dpr: 2, viewport: [1280, 720], pointer: 'fine', hover: true, webdriver: 'nu', altceva: 1 },
    timeline: [['blur', 120]],
    motion: [[1, 0, 0, 0, 0, 9.8, 0, null, null, null], ['rând greșit']],
    attempts: [tracked, { points, approach: 'nimic', board: [1, 2] }, { points }, { points }],
  });
  assert.equal(sent.status, 200);

  const [file] = await readdir(path.join(app.dataDir, 'ecou'));
  const saved = JSON.parse(await readFile(path.join(app.dataDir, 'ecou', file), 'utf8'));
  const [first, second] = saved.attempts;
  // coloana de altă lungime și cea necunoscută nu ajung pe disc
  assert.deepEqual(first.channels, { raw: column, buttons });
  assert.deepEqual(first.board, tracked.board);
  assert.deepEqual(first.dot, tracked.dot);
  assert.deepEqual(first.times, tracked.times);
  assert.equal(first.mode, 'toggle');
  assert.deepEqual(first.approach, tracked.approach);
  assert.equal(first.approachType, 'mouse');
  assert.deepEqual(first.misses, tracked.misses);
  assert.deepEqual(first.discarded, tracked.discarded);
  assert.equal(first.extraPointers, 0);
  assert.deepEqual(Object.keys(second).sort(), ['duration', 'pointerType', 'points', 'trusted']);

  assert.equal(saved.v, 2);
  assert.deepEqual(saved.env, { dpr: 2, viewport: [1280, 720], pointer: 'fine', hover: true });
  assert.deepEqual(saved.timeline, [['blur', 120]]);
  assert.equal(saved.motion, undefined);
  assert.equal(typeof saved.elapsedMs, 'number');
});

/** Trece proba Ecou cu desenele unui om adevărat; `change` le poate strica înainte. */
async function drawAsHuman(app, clock, change = (payload) => payload) {
  const { id } = await app.session();
  const { challenge } = (await app.api('POST', `/sessions/${id}/probes/ecou/start`)).body;
  const { payload, elapsedMs } = await humanSession(challenge);
  clock.time += elapsedMs;
  const sent = await app.api('POST', `/sessions/${id}/probes/ecou/submit`, change(payload));
  assert.equal(sent.status, 200);
  return { id, sent: sent.body };
}

test('ecou: un om adevărat e „human”; radiografia ajunge doar în demo-ul local', async (t) => {
  const clock = { time: Date.now() };
  const app = await boot(t, { now: () => clock.time });

  const { id, sent } = await drawAsHuman(app, clock);
  assert.equal(sent.result.verdict, 'human');
  assert.equal((await app.api('GET', `/sessions/${id}`)).body.verdict, 'human');
  // răspunsul public nu spune nici scorul, nici ce s-a verificat
  const { at, ...result } = sent.result;
  assert.deepEqual(result, { verdict: 'human', score: null, details: { note: 'Desenele au fost analizate.' } });
  // demo-ul local vede verificările, dar fără valorile măsurate
  assert.ok(sent.preview.checks.length > 40);
  for (const check of sent.preview.checks) {
    assert.deepEqual(Object.keys(check).filter((key) => !['attempt', 'round'].includes(key)).sort(), ['id', 'label', 'state']);
  }
  // fiecare desen e verificat, nu doar primele două
  assert.deepEqual([...new Set(sent.preview.checks.map((check) => check.attempt))].sort(), [0, 1, 2, 3, undefined].sort());

  const [file] = await readdir(path.join(app.dataDir, 'ecou'));
  const saved = JSON.parse(await readFile(path.join(app.dataDir, 'ecou', file), 'utf8'));
  assert.equal(saved.verdict, 'human');
  assert.equal(saved.checks.length, sent.preview.checks.length);
  assert.ok(saved.checks.some((check) => typeof check.value === 'number'));
  // desenele pornesc din punctele alese de server
  assert.ok(saved.checks.filter((check) => check.id === 'start').every((check) => check.state === 'human'));

  // pentru un vizitator de pe alt calculator nu există radiografie
  process.env.NODE_ENV = 'production';
  t.after(() => { delete process.env.NODE_ENV; });
  assert.equal((await drawAsHuman(app, clock)).sent.preview, undefined);
});

/** Un desen neregulat, cu ritm neregulat; alt `seed`, alt desen. */
function wobbly(seed) {
  let t = 0;
  return Array.from({ length: 48 }, (_, index) => {
    const angle = (index / 48) * 2 * Math.PI;
    const radius = 100 * (1 + 0.2 * Math.sin(3 * angle + seed) + 0.1 * Math.cos(seed * angle));
    if (index > 0) t += 12 + 6 * Math.sin(index * 0.4 + seed);
    return [300 + radius * Math.cos(angle), 200 + radius * Math.sin(angle), t];
  });
}

test('ecou: un desen redat în altă sesiune, chiar mutat, mărit și rotit, e „bot”', async (t) => {
  const clock = { time: Date.now() };
  const app = await boot(t, { now: () => clock.time });

  assert.equal((await drawAsHuman(app, clock)).sent.result.verdict, 'human');

  // aceeași înregistrare, cu fiecare desen mărit și rotit în jurul punctului de pornire,
  // iar unul întors și în oglindă
  const [cos, sin] = [Math.cos(0.5), Math.sin(0.5)];
  const turned = ({ dot: [x, y] }, flip) => (point) => ({
    ...point,
    x: x + 1.5 * (flip * (point.x - x) * cos - (point.y - y) * sin),
    y: y + 1.5 * (flip * (point.x - x) * sin + (point.y - y) * cos),
  });
  const replayed = (await drawAsHuman(app, clock, (payload) => ({
    ...payload,
    attempts: payload.attempts.map((attempt, index) => ({ ...attempt, points: attempt.points.map(turned(attempt, index === 1 ? -1 : 1)) })),
  }))).sent.result;
  assert.equal(replayed.verdict, 'bot');
  // nota ajunge la oricine: fără cifre din analiză
  assert.doesNotMatch(replayed.details.note, /\d/);

  const files = await readdir(path.join(app.dataDir, 'ecou'));
  const saved = await Promise.all(files.map(async (file) => JSON.parse(await readFile(path.join(app.dataDir, 'ecou', file), 'utf8'))));
  assert.deepEqual(saved.map((record) => record.replay).sort(), ['same', null].sort());
});

test('ecou: un răspuns sosit mai repede decât au durat desenele e „bot”', async (t) => {
  const clock = { time: Date.now() };
  const app = await boot(t, { now: () => clock.time });
  const { id } = await app.session();
  await app.api('POST', `/sessions/${id}/probes/ecou/start`);

  // patru desene de câte o jumătate de secundă, sosite după 100 ms
  clock.time += 100;
  const sent = await app.api('POST', `/sessions/${id}/probes/ecou/submit`, { attempts: [1, 2, 3, 4].map((seed) => ({ points: wobbly(seed) })) });
  assert.equal(sent.body.result.verdict, 'bot');

  const [file] = await readdir(path.join(app.dataDir, 'ecou'));
  const saved = JSON.parse(await readFile(path.join(app.dataDir, 'ecou', file), 'utf8'));
  assert.equal(saved.elapsedMs, 100);
  assert.ok(saved.claimedMs > 1000);
});

test('ecou: eticheta de colectare e primită doar când serverul strânge date', async (t) => {
  const app = await boot(t);
  const labelled = async () => {
    const { id } = await app.session();
    await app.api('POST', `/sessions/${id}/probes/ecou/start`);
    await app.api('POST', `/sessions/${id}/probes/ecou/submit`, {
      kind: 'human', participantId: 'p07', device: 'trackpad',
      attempts: Array.from({ length: 4 }, () => ({ points: wobbly(Math.random() * 100) })),
    });
    const files = (await readdir(path.join(app.dataDir, 'ecou'))).sort();
    return JSON.parse(await readFile(path.join(app.dataDir, 'ecou', files.at(-1)), 'utf8'));
  };

  const plain = await labelled();
  assert.equal(plain.kind, 'unlabeled');
  assert.equal(plain.participantId, undefined);
  assert.equal(plain.device, 'trackpad');

  process.env.ECOU_COLLECT = '1';
  t.after(() => delete process.env.ECOU_COLLECT);
  const collected = await labelled();
  assert.equal(collected.kind, 'human');
  assert.equal(collected.participantId, 'p07');
});

test('o probă expirată nu mai primește răspuns', async (t) => {
  const slow = {
    id: 'slow',
    title: 'Lentă',
    description: '',
    maxAttempts: 2,
    ttlMs: 30,
    start: () => ({}),
    submit: () => ({ result: { verdict: 'human' } }),
  };
  const app = await boot(t, { probes: new Map([[slow.id, slow]]) });
  const { id } = await app.session();

  await app.api('POST', `/sessions/${id}/probes/slow/start`);
  await wait(60);
  const late = await app.api('POST', `/sessions/${id}/probes/slow/submit`, {});
  assert.equal(late.status, 410);
  assert.equal(late.body.error, 'expired');

  await app.api('POST', `/sessions/${id}/probes/slow/start`);
  const onTime = await app.api('POST', `/sessions/${id}/probes/slow/submit`, {});
  assert.equal(onTime.body.result.verdict, 'human');
  assert.equal(onTime.body.result.score, null);
});

test('o probă în mai mulți pași, un secret ținut pe server și un verdict invalid', async (t) => {
  const steps = {
    id: 'steps',
    title: 'Pași',
    description: '',
    maxAttempts: 3,
    ttlMs: 5000,
    start(ctx) {
      ctx.secret.left = 2;
      return { step: 1 };
    },
    submit(ctx, payload) {
      if (payload.fail) throw new HttpError(400, 'bad_payload', 'Nu așa.');
      if (payload.broken) return { result: { verdict: 'poate' } };
      ctx.secret.left -= 1;
      return ctx.secret.left > 0 ? { next: { step: 2 } } : { result: { verdict: 'bot', score: 0.1, details: { why: 'test' } } };
    },
  };
  const app = await boot(t, { probes: new Map([[steps.id, steps]]) });
  const { id } = await app.session();
  const submit = (body) => app.api('POST', `/sessions/${id}/probes/steps/submit`, body);

  assert.equal((await submit({})).status, 409); // nepornită
  assert.deepEqual((await app.api('POST', `/sessions/${id}/probes/steps/start`)).body.challenge, { step: 1 });

  assert.equal((await submit({ fail: true })).status, 400);
  const broken = await submit({ broken: true });
  assert.equal(broken.status, 500);
  assert.equal(broken.body.error, 'server_error');

  const first = await submit({});
  assert.equal(first.body.done, false);
  assert.deepEqual(first.body.challenge, { step: 2 });
  const second = await submit({});
  assert.equal(second.body.done, true);
  assert.deepEqual(
    { verdict: second.body.result.verdict, score: second.body.result.score, details: second.body.result.details },
    { verdict: 'bot', score: 0.1, details: { why: 'test' } },
  );
  assert.equal((await app.api('GET', `/sessions/${id}`)).body.verdict, 'bot');
  assert.equal((await app.api('POST', `/sessions/${id}/probes/nimic/start`)).status, 404);
});

test('legarea: cod greșit, prea multe încercări, un dispozitiv pe sesiune', async (t) => {
  const app = await boot(t, { maxPairTries: 3 });
  const first = await app.session();
  const second = await app.session();
  const device = await app.device();

  assert.equal((await app.api('POST', `/sessions/${first.id}/device`, { code: 'ZZZZ' })).status, 404);
  assert.equal((await app.api('POST', `/sessions/${first.id}/device`, {})).status, 404);

  // Codul se poate tasta cu litere mici și cu spații.
  const spaced = `${device.code.slice(0, 2).toLowerCase()} ${device.code.slice(2).toLowerCase()}`;
  assert.equal((await app.api('POST', `/sessions/${first.id}/device`, { code: spaced })).status, 200);

  // Codul a fost folosit: altă sesiune nu mai poate lua dispozitivul.
  assert.equal((await app.api('POST', `/sessions/${second.id}/device`, { code: device.code })).status, 404);

  // Sesiunea legată nu primește al doilea dispozitiv.
  const other = await app.device();
  const refused = await app.api('POST', `/sessions/${first.id}/device`, { code: other.code });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, 'device_already_bound');

  // A doua sesiune a încercat deja un cod; încă două greșite și limita de trei e atinsă.
  await app.api('POST', `/sessions/${second.id}/device`, { code: 'AAAA' });
  await app.api('POST', `/sessions/${second.id}/device`, { code: 'BBBB' });
  const blocked = await app.api('POST', `/sessions/${second.id}/device`, { code: other.code });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error, 'too_many_pair_tries');
});

test('dispozitivul se poate elibera, deconecta și reconecta', async (t) => {
  const app = await boot(t);
  const { id } = await app.session();
  const device = await app.device();
  await app.api('POST', `/sessions/${id}/device`, { code: device.code });
  await device.states.next();

  // Deconectat: legătura rămâne, dar proba haptică nu pornește.
  device.socket.close();
  await wait(50);
  assert.deepEqual((await app.api('GET', `/sessions/${id}`)).body.device, { name: 'Telefon de test', connected: false, ready: false, haptics: true });
  assert.equal((await app.api('POST', `/sessions/${id}/probes/haptic/start`)).body.error, 'device_required');

  // Aceeași cheie: revine în aceeași sesiune, fără cod nou.
  const back = await app.device({}, { keys: device.keys });
  assert.equal(back.code, null);
  assert.equal((await app.api('GET', `/sessions/${id}`)).body.device.connected, true);

  back.socket.emit('device:release');
  const released = await back.states.next();
  assert.equal(released.paired, false);
  assert.match(released.code, /^[A-Z2-9]{4}$/);
  assert.equal((await app.api('GET', `/sessions/${id}`)).body.device, null);
});

test('sesiunea nouă a aceluiași browser păstrează dispozitivul', async (t) => {
  const app = await boot(t);
  const old = await app.session();
  const device = await pair(app, old.id);

  const next = await app.session({ previous: old.id });
  assert.deepEqual(next.device, { name: 'Telefon de test', connected: true, ready: true, haptics: true });
  assert.equal((await app.api('GET', `/sessions/${old.id}`)).body.device, null);

  await app.api('POST', `/sessions/${next.id}/probes/haptic/start`);
  assert.equal((await device.messages.next()).type, 'play');
});

test('o sesiune expirată dispare și își eliberează dispozitivul', async (t) => {
  let time = 1_000_000;
  const app = await boot(t, { now: () => time, sessionTtlMs: 1000 });
  const { id } = await app.session();
  const device = await pair(app, id);
  await device.states.next();

  time += 1001;
  assert.equal((await app.api('GET', `/sessions/${id}`)).status, 404);
  const released = await device.states.next();
  assert.equal(released.paired, false);
  assert.match(released.code, /^[A-Z2-9]{4}$/);
});

test('socket: sesiune necunoscută, rol greșit și dispozitiv fără o cheie publică bună', async (t) => {
  const app = await boot(t);
  const refusal = (auth) =>
    new Promise((resolve) => {
      const socket = app.socket(auth);
      socket.on('connect_error', (error) => resolve(error.message));
      socket.on('connect', () => resolve('connected'));
    });
  const publicKey = await publicKeyOf(await generateDeviceKey());
  const offCurve = Buffer.alloc(65, 7);
  offCurve[0] = 4;

  assert.equal(await refusal({ role: 'page', sessionId: 'nu-exista' }), 'session_not_found');
  assert.equal(await refusal({ role: 'altceva' }), 'bad_role');
  // protocolul vechi: un token ales de dispozitiv nu mai e o identitate
  assert.equal(await refusal({ role: 'device', token: 'y'.repeat(40) }), 'bad_device_key');
  assert.equal(await refusal({ role: 'device', v: VERSION }), 'bad_device_key');
  assert.equal(await refusal({ role: 'device', v: 1, publicKey }), 'bad_device_key');
  assert.equal(await refusal({ role: 'device', v: VERSION, publicKey: publicKey.slice(1) }), 'bad_device_key');
  assert.equal(await refusal({ role: 'device', v: VERSION, publicKey: offCurve.toString('base64url') }), 'bad_device_key');
  // o cheie bună trece de poartă; dovada și înscrierea vin după (test/security.test.js)
  assert.equal(await refusal({ role: 'device', v: VERSION, publicKey }), 'connected');
});

test('tokenul: un verdict, o singură folosire, doar cu secretul site-ului', async (t) => {
  const clock = { time: Date.now() };
  const app = await boot(t, { siteSecret: 'secretul-site-ului', returnOrigins: ['http://site.test'], now: () => clock.time });
  const { id } = await app.session();
  const verify = (body) => app.api('POST', '/siteverify', body);

  const early = await app.api('POST', `/sessions/${id}/token`);
  assert.equal(early.status, 409);
  assert.equal(early.body.error, 'no_verdict');

  await app.api('POST', `/sessions/${id}/probes/ecou/start`);
  clock.time += 5000;
  await app.api('POST', `/sessions/${id}/probes/ecou/submit`, { attempts: computed() });

  for (const returnUrl of ['http://alt-site.test/', 'javascript:alert(1)', 'nu e adresă', 42]) {
    const refused = await app.api('POST', `/sessions/${id}/token`, { returnUrl });
    assert.equal(refused.status, 400);
    assert.equal(refused.body.error, 'return_not_allowed');
  }

  const issued = await app.api('POST', `/sessions/${id}/token`, { returnUrl: 'http://site.test/carte?pagina=2' });
  assert.equal(issued.status, 201);
  assert.equal(issued.body.redirect, `http://site.test/carte?pagina=2&token=${issued.body.token}`);
  assert.equal((await app.api('POST', `/sessions/${id}/token`)).body.error, 'token_already_issued');

  assert.equal((await verify({ secret: 'gresit', token: issued.body.token })).status, 401);
  assert.equal((await verify({ token: issued.body.token })).status, 401);

  const first = await verify({ secret: 'secretul-site-ului', token: issued.body.token });
  assert.deepEqual(first.body, { success: true, verdict: 'bot', probes: { haptic: null, ecou: 'bot', brightness: null } });
  const second = await verify({ secret: 'secretul-site-ului', token: issued.body.token });
  assert.deepEqual(second.body, { success: false, error: 'invalid_or_used_token' });
  assert.deepEqual((await verify({ secret: 'secretul-site-ului' })).body, { success: false, error: 'invalid_or_used_token' });
});

test('tokenul expiră', async (t) => {
  let time = 5_000_000;
  const app = await boot(t, { now: () => time, tokenTtlMs: 1000 });
  const { id } = await app.session();
  await app.api('POST', `/sessions/${id}/probes/ecou/start`);
  await app.api('POST', `/sessions/${id}/probes/ecou/submit`, { attempts: computed() });
  const { token } = (await app.api('POST', `/sessions/${id}/token`)).body;

  time += 1001;
  const late = await app.api('POST', '/siteverify', { secret: app.config.siteSecret, token });
  assert.deepEqual(late.body, { success: false, error: 'expired_token' });
});

test('limita de sesiuni pe minut și cereri care nu pot fi citite', async (t) => {
  const app = await boot(t, { sessionsPerMinute: 2 });
  assert.equal((await app.api('POST', '/sessions')).status, 201);
  assert.equal((await app.api('POST', '/sessions')).status, 201);
  const refused = await app.api('POST', '/sessions');
  assert.equal(refused.status, 429);
  assert.equal(refused.body.error, 'too_many_sessions');

  const broken = await fetch(`${app.url}/api/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{ nu e json',
  });
  assert.equal(broken.status, 400);
  assert.equal((await broken.json()).error, 'bad_request');
  assert.equal((await app.api('GET', '/altceva')).body.error, 'not_found');
});

test('paginile și fișierele comune sunt servite', async (t) => {
  const app = await boot(t);
  for (const route of ['/', '/haptic/', '/ecou/', '/brightness/', '/device/', '/css/base.css', '/js/api.js', '/shared/verdict.js', '/shared/haptic.js', '/shared/device-channel.js', '/socket.io/socket.io.esm.min.js']) {
    const response = await fetch(`${app.url}${route}`);
    assert.equal(response.status, 200, route);
  }
  const script = await fetch(`${app.url}/shared/verdict.js`);
  assert.match(script.headers.get('content-type'), /javascript/);

  assert.equal((await fetch(`${app.url}/nu-exista`)).status, 404);
  assert.equal((await fetch(`${app.url}/..%2Fpackage.json`)).status, 404);
  assert.equal((await fetch(`${app.url}/shared/..%2Fserver%2Fconfig.js`)).status, 404);
  const info = await app.api('GET', '/info');
  assert.ok(Array.isArray(info.body.lanUrls));
});

test('codul QR: doar pagina de dispozitiv a acestui server, eventual cu token de legare', async (t) => {
  const app = await boot(t);
  const qr = (url) => fetch(`${app.url}/api/qr?url=${encodeURIComponent(url)}`);
  const host = new URL(app.url).host;

  for (const url of [`${app.url}/device/`, `${app.url}/device/#pair=${'a'.repeat(22)}`]) {
    const ok = await qr(url);
    assert.equal(ok.status, 200, url);
    assert.match(ok.headers.get('content-type'), /^image\/svg\+xml/);
    assert.match(await ok.text(), /^<svg /);
  }

  const refused = [
    '',
    'https://altceva.example/device/',
    `${app.url}/login`,
    `${app.url}/device/?x=1`,
    `${app.url}/device/#key=secret`,
    `http://a:b@${host}/device/`,
    'javascript:alert(1)//device/',
    `${app.url}/device/#pair=${'a'.repeat(300)}`,
  ];
  for (const url of refused) assert.equal((await qr(url)).status, 400, url);
  assert.equal((await fetch(`${app.url}/api/qr`)).status, 400);
});

test('legarea din QR: tokenul leagă direct telefonul, o singură dată', async (t) => {
  const clock = { time: 1_000_000 };
  const app = await boot(t, { now: () => clock.time });
  const { id } = await app.session();
  const link = (sid) => app.api('POST', `/sessions/${sid}/pair-link`);
  const scan = (device, token) => device.socket.timeout(1000).emitWithAck('device:pair', token);

  const first = await link(id);
  assert.equal(first.status, 201);
  assert.match(first.body.token, /^[\w-]{22}$/);
  assert.equal(first.body.ttlMs, 10 * 60_000);

  // telefonul deschide /device/#pair=<token>: legat fara cod tastat
  const phone = await app.device();
  assert.deepEqual(await scan(phone, first.body.token), { ok: true });
  assert.equal((await phone.states.next()).paired, true);
  assert.equal((await app.api('GET', `/sessions/${id}`)).body.device.connected, true);

  // tokenul merge o singura data; sesiunea legata nu ia alt telefon
  const other = await app.device();
  assert.deepEqual(await scan(other, first.body.token), { ok: false, error: 'pair_link_expired' });
  assert.deepEqual(await scan(other, (await link(id)).body.token), { ok: false, error: 'device_already_bound' });

  // scanarea muta telefonul legat pe sesiunea noua
  const newer = await app.session();
  assert.deepEqual(await scan(phone, (await link(newer.id)).body.token), { ok: true });
  assert.equal((await phone.states.next()).paired, false);
  assert.equal((await phone.states.next()).paired, true);
  assert.equal((await app.api('GET', `/sessions/${id}`)).body.device, null);
  assert.equal((await app.api('GET', `/sessions/${newer.id}`)).body.device.connected, true);

  // pagina elibereaza telefonul: el primeste un cod nou
  const released = await app.api('DELETE', `/sessions/${newer.id}/device`);
  assert.equal(released.status, 200);
  assert.equal(released.body.device, null);
  const unpaired = await phone.states.next();
  assert.equal(unpaired.paired, false);
  assert.match(unpaired.code, /^[A-Z2-9]{4}$/);

  // un link nou il anuleaza pe cel vechi; un link expira; gunoiul e refuzat
  const old = await link(id);
  const current = await link(id);
  assert.deepEqual(await scan(other, old.body.token), { ok: false, error: 'pair_link_expired' });
  clock.time += current.body.ttlMs + 1;
  assert.deepEqual(await scan(other, current.body.token), { ok: false, error: 'pair_link_expired' });
  assert.deepEqual(await scan(other, 42), { ok: false, error: 'pair_link_expired' });
  assert.equal((await link('nu-exista')).status, 404);
});
