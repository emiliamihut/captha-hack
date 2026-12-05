import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { HttpError } from '../server/errors.js';
import { combineVerdicts } from '../shared/verdict.js';
import { boot, circle, inbox, wait } from './helpers.js';

const wrong = (digits) => digits.map((digit) => (digit === 1 ? 2 : 1));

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
  assert.deepEqual(created.body.probes.map((probe) => probe.id), ['haptic', 'ecou']);
  assert.equal(created.body.verdict, 'pending');
  assert.equal(created.body.device, null);
  assert.ok(created.body.probes.every((probe) => probe.status === 'idle' && probe.result === null));

  const read = await app.api('GET', `/sessions/${created.body.id}`);
  assert.deepEqual(read.body, created.body);
  assert.equal((await app.api('GET', '/sessions/nu-exista')).status, 404);
});

test('ecou: pornire, trimitere, salvare pe disc și verdict', async (t) => {
  const app = await boot(t);
  const { id } = await app.session();

  const started = await app.api('POST', `/sessions/${id}/probes/ecou/start`);
  assert.equal(started.status, 200);
  assert.equal(started.body.challenge.attempts, 2);
  assert.equal(started.body.challenge.start.length, 2);
  assert.equal(started.body.attemptsLeft, 4);

  const sent = await app.api('POST', `/sessions/${id}/probes/ecou/submit`, {
    kind: 'test',
    device: 'mouse',
    attempts: [{ points: circle(), pointerType: 'mouse', trusted: true }, { points: circle(40, 104) }],
  });
  assert.equal(sent.status, 200);
  assert.equal(sent.body.done, true);
  assert.equal(sent.body.result.verdict, 'unclear');
  assert.equal(sent.body.result.score, null);
  assert.equal(sent.body.result.details.metrics, undefined);

  const files = await readdir(path.join(app.dataDir, 'ecou'));
  assert.equal(files.length, 1);
  const saved = JSON.parse(await readFile(path.join(app.dataDir, 'ecou', files[0]), 'utf8'));
  assert.equal(saved.kind, 'test');
  assert.equal(saved.challenge.shape, started.body.challenge.shape);
  assert.deepEqual(saved.attempts[1], { points: circle(40, 104), pointerType: 'unknown', trusted: false });

  const view = (await app.api('GET', `/sessions/${id}`)).body;
  assert.equal(view.verdict, 'unclear');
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
    { attempts: [{ points: circle() }] },
    { attempts: [{ points: circle() }, { points: [[1, 2, 3]] }] },
    { attempts: [{ points: circle() }, { points: circle().map(([x, y]) => [x, y, 'acum']) }] },
  ]) {
    const refused = await app.api('POST', `/sessions/${id}/probes/ecou/submit`, body);
    assert.equal(refused.status, 400);
    assert.equal(refused.body.error, 'bad_payload');
  }

  const accepted = await app.api('POST', `/sessions/${id}/probes/ecou/submit`, {
    attempts: [{ points: circle() }, { points: circle() }],
  });
  assert.equal(accepted.status, 200);
});

test('haptic: fără dispozitiv nu pornește și nu consumă încercări', async (t) => {
  const app = await boot(t);
  const { id } = await app.session();
  const refused = await app.api('POST', `/sessions/${id}/probes/haptic/start`);
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, 'device_required');
  const view = (await app.api('GET', `/sessions/${id}`)).body;
  assert.equal(view.probes.find((probe) => probe.id === 'haptic').attemptsLeft, 3);
});

test('haptic: codul ajunge doar la dispozitiv, iar răspunsul corect dă „human”', async (t) => {
  const app = await boot(t);
  const { id } = await app.session();

  const page = app.socket({ role: 'page', sessionId: id });
  const pageUpdates = inbox(page, 'session:update');
  const pageMessages = inbox(page, 'probe');
  await new Promise((resolve) => page.on('connect', resolve));

  const device = await pair(app, id);
  assert.deepEqual(await device.states.next(), { paired: true, code: null, name: 'Telefon de test' });
  await pageUpdates.next();
  assert.deepEqual((await app.api('GET', `/sessions/${id}`)).body.device, { name: 'Telefon de test', connected: true });

  const started = await app.api('POST', `/sessions/${id}/probes/haptic/start`);
  assert.equal(started.status, 200);
  assert.deepEqual(started.body.challenge, { length: 4, maxDigit: 5 });
  assert.deepEqual(Object.keys(started.body).sort(), ['attemptsLeft', 'challenge', 'deadline']);

  const played = await device.messages.next();
  assert.equal(played.probe, 'haptic');
  assert.equal(played.type, 'play');
  const { digits } = played.payload;
  assert.equal(digits.length, 4);
  assert.ok(digits.every((digit) => Number.isInteger(digit) && digit >= 1 && digit <= 5));

  // Pagina nu primește codul nici prin socket, nici în starea sesiunii.
  await wait(50);
  assert.equal(pageMessages.count(), 0);
  const during = await app.api('GET', `/sessions/${id}`);
  assert.equal(JSON.stringify(during.body).includes(JSON.stringify(digits)), false);
  assert.equal(during.body.probes.find((probe) => probe.id === 'haptic').status, 'active');

  const answered = await app.api('POST', `/sessions/${id}/probes/haptic/submit`, { digits });
  assert.equal(answered.status, 200);
  assert.equal(answered.body.result.verdict, 'human');
  assert.equal((await app.api('GET', `/sessions/${id}`)).body.verdict, 'human');

  // Același cod nu mai poate fi trimis a doua oară.
  assert.equal((await app.api('POST', `/sessions/${id}/probes/haptic/submit`, { digits })).status, 409);

  const log = (await readFile(path.join(app.dataDir, 'results.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(log.length, 1);
  assert.equal(log[0].probe, 'haptic');
  assert.equal(log[0].verdict, 'human');
});

test('haptic: după trei coduri greșite nu mai sunt încercări', async (t) => {
  const app = await boot(t);
  const { id } = await app.session();
  const device = await pair(app, id);
  const codes = [];

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const started = await app.api('POST', `/sessions/${id}/probes/haptic/start`);
    assert.equal(started.body.attemptsLeft, 3 - attempt);
    const { digits } = (await device.messages.next()).payload;
    codes.push(digits.join(''));

    const malformed = await app.api('POST', `/sessions/${id}/probes/haptic/submit`, { digits: [1, 2, 9, 4] });
    assert.equal(malformed.status, 400);

    const answered = await app.api('POST', `/sessions/${id}/probes/haptic/submit`, { digits: wrong(digits) });
    assert.equal(answered.body.result.verdict, 'unclear');
    assert.equal('code' in answered.body.result.details, false);
  }

  const refused = await app.api('POST', `/sessions/${id}/probes/haptic/start`);
  assert.equal(refused.status, 429);
  assert.equal(refused.body.error, 'no_attempts_left');
  assert.equal(device.messages.count(), 0);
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
  const token = 'x'.repeat(40);
  const device = await app.device({ token });
  await app.api('POST', `/sessions/${id}/device`, { code: device.code });
  await device.states.next();

  // Deconectat: legătura rămâne, dar proba haptică nu pornește.
  device.socket.close();
  await wait(50);
  assert.deepEqual((await app.api('GET', `/sessions/${id}`)).body.device, { name: 'Telefon de test', connected: false });
  assert.equal((await app.api('POST', `/sessions/${id}/probes/haptic/start`)).body.error, 'device_required');

  // Același token: revine în aceeași sesiune, fără cod nou.
  const back = await app.device({ token });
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
  assert.deepEqual(next.device, { name: 'Telefon de test', connected: true });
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

test('socket: sesiune necunoscută, rol greșit și cheia de dispozitiv', async (t) => {
  const app = await boot(t, { deviceKey: 'cheia-echipei' });
  const refusal = (auth) =>
    new Promise((resolve) => {
      const socket = app.socket(auth);
      socket.on('connect_error', (error) => resolve(error.message));
      socket.on('connect', () => resolve('connected'));
    });
  const token = 'y'.repeat(40);

  assert.equal(await refusal({ role: 'page', sessionId: 'nu-exista' }), 'session_not_found');
  assert.equal(await refusal({ role: 'altceva' }), 'bad_role');
  assert.equal(await refusal({ role: 'device', token }), 'device_key_required');
  assert.equal(await refusal({ role: 'device', token, key: 'gresita' }), 'device_key_required');
  assert.equal(await refusal({ role: 'device', token: 'scurt', key: 'cheia-echipei' }), 'bad_device_token');
  assert.equal(await refusal({ role: 'device', token, key: 'cheia-echipei' }), 'connected');
});

test('tokenul: un verdict, o singură folosire, doar cu secretul site-ului', async (t) => {
  const app = await boot(t, { siteSecret: 'secretul-site-ului', returnOrigins: ['http://site.test'] });
  const { id } = await app.session();
  const verify = (body) => app.api('POST', '/siteverify', body);

  const early = await app.api('POST', `/sessions/${id}/token`);
  assert.equal(early.status, 409);
  assert.equal(early.body.error, 'no_verdict');

  await app.api('POST', `/sessions/${id}/probes/ecou/start`);
  await app.api('POST', `/sessions/${id}/probes/ecou/submit`, { attempts: [{ points: circle() }, { points: circle() }] });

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
  assert.deepEqual(first.body, { success: true, verdict: 'unclear', probes: { haptic: null, ecou: 'unclear' } });
  const second = await verify({ secret: 'secretul-site-ului', token: issued.body.token });
  assert.deepEqual(second.body, { success: false, error: 'invalid_or_used_token' });
  assert.deepEqual((await verify({ secret: 'secretul-site-ului' })).body, { success: false, error: 'invalid_or_used_token' });
});

test('tokenul expiră', async (t) => {
  let time = 5_000_000;
  const app = await boot(t, { now: () => time, tokenTtlMs: 1000 });
  const { id } = await app.session();
  await app.api('POST', `/sessions/${id}/probes/ecou/start`);
  await app.api('POST', `/sessions/${id}/probes/ecou/submit`, { attempts: [{ points: circle() }, { points: circle() }] });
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
  for (const route of ['/', '/haptic/', '/ecou/', '/device/', '/css/base.css', '/js/api.js', '/shared/verdict.js', '/socket.io/socket.io.esm.min.js']) {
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
