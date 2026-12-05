import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { CODE_LENGTH, GAP_MS, LEAD_MS, MAX_DIGIT, PULSE_MS, WINDOW_MS, digitPattern, playMs } from '../shared/haptic.js';
import { boot, inbox, pulses, wait } from './helpers.js';

/** Serviciul cu ceas fals, o sesiune si un dispozitiv legat (pregatit, daca `ready`). */
async function setup(t, { ready = true } = {}) {
  const clock = { time: 1_000_000 };
  const app = await boot(t, { now: () => clock.time });
  const { id } = await app.session();
  const device = await app.device({}, { ready });
  const paired = await app.api('POST', `/sessions/${id}/device`, { code: device.code });
  assert.equal(paired.status, 200);
  await device.states.next(); // starea "legat"
  return {
    app,
    id,
    device,
    clock,
    start: () => app.api('POST', `/sessions/${id}/probes/haptic/start`),
    submit: (body) => app.api('POST', `/sessions/${id}/probes/haptic/submit`, body),
    view: async () => (await app.api('GET', `/sessions/${id}`)).body,
  };
}

/** Raspunsul paginii dupa o cifra care nu e ultima: acelasi, oricare ar fi cifra. */
const nextStep = (step, started) => ({
  done: false,
  challenge: { length: CODE_LENGTH, maxDigit: MAX_DIGIT, step, windowMs: WINDOW_MS },
  deadline: started.body.deadline,
  attemptsLeft: started.body.attemptsLeft,
});

test('tiparul: pauza de pregătire, apoi câte un puls scurt pentru fiecare unitate', () => {
  assert.deepEqual(digitPattern(1), [0, LEAD_MS, PULSE_MS]);
  assert.deepEqual(digitPattern(3), [0, LEAD_MS, PULSE_MS, GAP_MS, PULSE_MS, GAP_MS, PULSE_MS]);
  for (let digit = 1; digit <= MAX_DIGIT; digit += 1) {
    const pattern = digitPattern(digit);
    assert.equal(pulses(pattern), digit);
    assert.equal(pattern.reduce((sum, ms) => sum + ms, 0), playMs(digit));
  }
  // aceeasi fereastra pentru orice cifra; incape si cea mai lunga redare
  assert.ok(playMs(MAX_DIGIT) < WINDOW_MS);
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

test('haptic: un browser care nu poate vibra (iPhone) → device_cannot_vibrate, fără încercare consumată', async (t) => {
  const app = await boot(t);
  const { id } = await app.session();
  const phone = await app.device({ haptics: false }, { ready: false });
  assert.equal((await app.api('POST', `/sessions/${id}/device`, { code: phone.code })).status, 200);
  const view = async () => (await app.api('GET', `/sessions/${id}`)).body;
  assert.deepEqual((await view()).device, { name: 'Telefon de test', connected: true, ready: false, haptics: false });

  // nici daca anunta ca e pregatit
  await phone.socket.timeout(1000).emitWithAck('device:ready', {});
  const refused = await app.api('POST', `/sessions/${id}/probes/haptic/start`);
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, 'device_cannot_vibrate');
  assert.equal((await view()).probes.find((probe) => probe.id === 'haptic').attemptsLeft, 3);
});

test('haptic: dispozitiv conectat, dar nepregătit → device_not_ready, fără încercare consumată', async (t) => {
  const { device, start, view } = await setup(t, { ready: false });
  assert.deepEqual((await view()).device, { name: 'Telefon de test', connected: true, ready: false, haptics: true });

  const refused = await start();
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, 'device_not_ready');
  assert.equal((await view()).probes.find((probe) => probe.id === 'haptic').attemptsLeft, 3);

  // omul atinge "Pregateste vibratiile" pe telefon
  await device.socket.timeout(1000).emitWithAck('device:ready', {});
  assert.equal((await view()).device.ready, true);
  assert.equal((await start()).status, 200);
});

test('haptic: cifrele ajung doar la dispozitiv, una câte una; corecte după vibrație → „human”', async (t) => {
  const { app, id, device, clock, start, submit, view } = await setup(t);
  const page = app.socket({ role: 'page', sessionId: id });
  const pageMessages = inbox(page, 'probe');
  await new Promise((resolve) => page.on('connect', resolve));

  const started = await start();
  assert.equal(started.status, 200);
  assert.deepEqual(started.body.challenge, { length: CODE_LENGTH, maxDigit: MAX_DIGIT, step: 1, windowMs: WINDOW_MS });

  for (let step = 1; step <= CODE_LENGTH; step += 1) {
    const played = await device.messages.next();
    assert.equal(played.probe, 'haptic');
    assert.equal(played.type, 'play');
    assert.deepEqual(played.payload, {
      step,
      of: CODE_LENGTH,
      pattern: played.payload.pattern,
      windowMs: WINDOW_MS,
    });
    const digit = pulses(played.payload.pattern);
    assert.ok(digit >= 1 && digit <= MAX_DIGIT);
    assert.equal(device.messages.count(), 0); // o singura cifra pe rand

    clock.time += playMs(digit) + 400;
    const reply = await submit({ digit });
    assert.equal(reply.status, 200);
    if (step < CODE_LENGTH) {
      assert.deepEqual(reply.body, nextStep(step + 1, started));
    } else {
      assert.equal(reply.body.done, true);
      assert.equal(reply.body.result.verdict, 'human');
      assert.equal(reply.body.result.score, 1);
      assert.equal(reply.body.result.details.correct, CODE_LENGTH);
    }
  }
  assert.equal((await device.messages.next()).type, 'end');

  // pagina nu a primit nimic prin socket
  await wait(50);
  assert.equal(pageMessages.count(), 0);
  assert.equal((await view()).verdict, 'human');

  // proba incheiata nu mai primeste raspunsuri
  assert.equal((await submit({ digit: 1 })).status, 409);

  const log = (await readFile(path.join(app.dataDir, 'results.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(log.length, 1);
  assert.equal(log[0].probe, 'haptic');
  assert.equal(log[0].verdict, 'human');
});

test('haptic: o cifră greșită nu se vede pe loc; la final „unclear”, cu câte cifre au fost corecte', async (t) => {
  const { device, clock, start, submit } = await setup(t);
  const started = await start();
  for (let step = 1; step <= CODE_LENGTH; step += 1) {
    const digit = pulses((await device.messages.next()).payload.pattern);
    // a doua cifra: ghicita imediat, si gresit (o ghicitoare gresita nu inseamna "bot")
    if (step !== 2) clock.time += playMs(digit) + 400;
    const reply = await submit({ digit: step === 2 ? (digit % MAX_DIGIT) + 1 : digit });
    if (step < CODE_LENGTH) {
      assert.deepEqual(reply.body, nextStep(step + 1, started)); // la fel ca la o cifra corecta
      continue;
    }
    const { result } = reply.body;
    assert.equal(result.verdict, 'unclear');
    assert.equal(result.score, 0.75);
    assert.equal(result.details.correct, 3);
    assert.equal(result.details.note, '3 din 4 cifre corecte.');
    assert.equal('code' in result.details, false);
  }
});

test('haptic: o cifră corectă sosită înainte să se termine vibrația ei → „bot”', async (t) => {
  const { device, clock, start, submit } = await setup(t);
  await start();
  for (let step = 1; step <= CODE_LENGTH; step += 1) {
    const digit = pulses((await device.messages.next()).payload.pattern);
    // prima cifra: corecta, dar imediat, ca de la un program care citeste tiparul
    if (step > 1) clock.time += playMs(digit) + 400;
    const reply = await submit({ digit });
    if (step < CODE_LENGTH) {
      assert.equal(reply.body.done, false); // nici acum nu afla nimic pe loc
      continue;
    }
    assert.equal(reply.body.result.verdict, 'bot');
    assert.equal(reply.body.result.score, 0);
    assert.equal(reply.body.result.details.correct, CODE_LENGTH);
    assert.equal(reply.body.result.details.times[0], 0);
  }
});

test('haptic: după fereastra unei cifre, proba se încheie „unclear”', async (t) => {
  const { device, clock, start, submit } = await setup(t);
  await start();
  await device.messages.next();
  clock.time += WINDOW_MS + 1;
  const late = await submit({ digit: 1 });
  assert.equal(late.status, 200);
  assert.equal(late.body.done, true);
  assert.equal(late.body.result.verdict, 'unclear');
  assert.equal(late.body.result.details.reason, 'timeout');
  assert.equal((await device.messages.next()).type, 'end');
});

test('haptic: răspuns greșit ca formă → 400, iar proba rămâne la aceeași cifră', async (t) => {
  const { device, clock, start, submit } = await setup(t);
  await start();
  const digit = pulses((await device.messages.next()).payload.pattern);
  for (const body of [{}, { digit: 0 }, { digit: MAX_DIGIT + 1 }, { digit: 2.5 }, { digit: '3' }, { digits: [1, 2, 3, 4] }]) {
    const refused = await submit(body);
    assert.equal(refused.status, 400, JSON.stringify(body));
    assert.equal(refused.body.error, 'bad_payload');
  }
  clock.time += playMs(digit) + 400;
  const accepted = await submit({ digit });
  assert.equal(accepted.body.challenge.step, 2);
  assert.equal((await device.messages.next()).payload.step, 2);
});

test('haptic: trei porniri, apoi nu mai sunt încercări', async (t) => {
  const { device, clock, start, submit } = await setup(t);
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const started = await start();
    assert.equal(started.body.attemptsLeft, 3 - attempt);
    await device.messages.next();
    clock.time += WINDOW_MS + 1;
    assert.equal((await submit({ digit: 1 })).body.result.details.reason, 'timeout');
    assert.equal((await device.messages.next()).type, 'end');
  }
  const refused = await start();
  assert.equal(refused.status, 429);
  assert.equal(refused.body.error, 'no_attempts_left');
  assert.equal(device.messages.count(), 0);
});

test('haptic: dispozitivul pleacă în mijlocul probei → „unclear”', async (t) => {
  const { device, clock, start, submit } = await setup(t);
  await start();
  const digit = pulses((await device.messages.next()).payload.pattern);
  device.socket.close();
  await wait(50);
  clock.time += playMs(digit) + 400;
  const reply = await submit({ digit });
  assert.equal(reply.body.done, true);
  assert.equal(reply.body.result.verdict, 'unclear');
  assert.equal(reply.body.result.details.reason, 'device_lost');
});

test('pregătirea se pierde la reconectare, iar pagina află când revine', async (t) => {
  const app = await boot(t);
  const { id } = await app.session();
  const page = app.socket({ role: 'page', sessionId: id });
  const updates = inbox(page, 'session:update');
  await new Promise((resolve) => page.on('connect', resolve));

  const device = await app.device();
  await app.api('POST', `/sessions/${id}/device`, { code: device.code });
  assert.equal((await app.api('GET', `/sessions/${id}`)).body.device.ready, true);

  device.socket.close();
  await wait(50);
  assert.deepEqual((await app.api('GET', `/sessions/${id}`)).body.device, {
    name: 'Telefon de test',
    connected: false,
    ready: false,
    haptics: true,
  });

  const back = await app.device({}, { ready: false, keys: device.keys });
  assert.equal((await app.api('GET', `/sessions/${id}`)).body.device.ready, false);
  while (updates.count() > 0) await updates.next(); // golim semnalele de pana acum
  await back.socket.timeout(1000).emitWithAck('device:ready', {});
  await updates.next();
  assert.equal((await app.api('GET', `/sessions/${id}`)).body.device.ready, true);
});
