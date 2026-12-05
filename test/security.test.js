import assert from 'node:assert/strict';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createHandshake, parsePublicKey } from '../server/channel.js';
import { FRAME_BYTES, VERSION, answerChallenge, generateDeviceKey, publicKeyOf } from '../shared/device-channel.js';
import { CODE_LENGTH, WINDOW_MS, playMs } from '../shared/haptic.js';
import { boot, passHaptic, pulses } from './helpers.js';

// Atacurile unui program care vrea verdictul "human" fara un om care simte vibratiile.
// Fiecare test joaca un atac si verifica faptul ca nu mai trece.

/**
 * Un intrus bate la usa canalului de dispozitive. `reply(challenge)` e raspunsul lui la salut.
 * Intoarce codul refuzului sau „admitted” daca serverul l-a primit ca dispozitiv.
 */
function knock(app, auth, reply = async () => ({})) {
  return new Promise((resolve) => {
    const socket = app.socket({ role: 'device', v: VERSION, name: 'intrus', ...auth });
    socket.on('connect_error', (error) => resolve(error.message));
    socket.on('device:refused', ({ error }) => resolve(error));
    socket.on('device:state', () => resolve('admitted'));
    socket.on('device:challenge', async (challenge, ack) => ack(await reply(challenge)));
  });
}

/** Serviciul cu ceas fals, o sesiune si un dispozitiv inscris, legat si pregatit. */
async function setup(t, overrides = {}) {
  const clock = { time: 1_000_000 };
  const app = await boot(t, { now: () => clock.time, ...overrides });
  const { id } = await app.session();
  const device = await app.device();
  assert.equal((await app.api('POST', `/sessions/${id}/device`, { code: device.code })).status, 200);
  return { app, id, device, clock };
}

test('atac: un program fără cheia de înscriere nu devine dispozitiv, deci nu ajunge la cifre', async (t) => {
  const app = await boot(t);
  const keys = await generateDeviceKey();
  const publicKey = await publicKeyOf(keys);
  const answer = (enrollKey) => async (challenge) => (await answerChallenge(keys, challenge, enrollKey)).reply;

  // atacul care trecea inainte: un token ales de program tinea loc de identitate
  assert.equal(await knock(app, { v: undefined, token: 'a'.repeat(48) }), 'bad_device_key');
  // cu o cheie proprie, dar fara cheia de inscriere a serverului
  assert.equal(await knock(app, { publicKey }, answer(null)), 'not_enrolled');
  assert.equal(await knock(app, { publicKey }, answer('o-cheie-ghicita')), 'bad_enroll_key');
  assert.equal(app.enrollment.count(), 0);

  // fara dispozitiv proba nu porneste, deci nicio cifra nu pleaca nicaieri
  const { id } = await app.session();
  const refused = await app.api('POST', `/sessions/${id}/probes/haptic/start`);
  assert.equal(refused.body.error, 'device_required');

  // acelasi dispozitiv, cu cheia pe care o are doar cine tine serverul
  assert.equal(await knock(app, { publicKey }, answer(app.config.deviceKey)), 'admitted');
  assert.equal(app.enrollment.count(), 1);
});

test('atac: cheia publică a unui dispozitiv înscris nu ajunge fără cheia lui privată', async (t) => {
  const { app, id, device } = await setup(t);
  const publicKey = await publicKeyOf(device.keys);
  const own = await generateDeviceKey();

  // intrusul a vazut cheia publica pe retea si se da drept dispozitivul
  assert.equal(await knock(app, { publicKey }, async () => ({ proof: 'AAAA' })), 'bad_proof');
  assert.equal(await knock(app, { publicKey }, async () => null), 'bad_proof');
  // dovada facuta cu alta cheie privata
  const forged = async (challenge) => (await answerChallenge(own, challenge, app.config.deviceKey)).reply;
  assert.equal(await knock(app, { publicKey }, forged), 'bad_proof');

  // o dovada adevarata, prinsa de pe fir si reluata: e legata de salutul ei
  const other = await app.device();
  const otherKey = await publicKeyOf(other.keys);
  let recorded = null;
  const honest = async (challenge) => {
    recorded = (await answerChallenge(other.keys, challenge)).reply;
    return recorded;
  };
  assert.equal(await knock(app, { publicKey: otherKey }, honest), 'admitted');
  assert.equal(await knock(app, { publicKey: otherKey }, async () => recorded), 'bad_proof');

  // dispozitivul adevarat nu a fost dat afara si primeste in continuare proba
  assert.deepEqual((await app.api('GET', `/sessions/${id}`)).body.device, {
    name: 'Telefon de test',
    connected: true,
    ready: true,
    haptics: true,
  });
  assert.equal((await app.api('POST', `/sessions/${id}/probes/haptic/start`)).status, 200);
  assert.equal((await device.messages.next()).type, 'play');
});

test('atac: cine ascultă rețeaua vede doar cadre criptate, la fel de lungi pentru orice cifră', async (t) => {
  const { app, id, device, clock } = await setup(t);
  const stranger = await app.device(); // alt dispozitiv inscris, cu cheile lui
  const digits = new Set();
  const sizes = new Set();
  const numbers = [];
  const wire = []; // octetii cadrelor, asa cum trec prin retea
  let sid = id;

  for (let round = 0; round < 12 && digits.size < 3; round += 1) {
    if (round > 0) sid = (await app.session({ previous: sid })).id;
    let reply = (await app.api('POST', `/sessions/${sid}/probes/haptic/start`)).body;
    for (let step = 1; step <= CODE_LENGTH + 1; step += 1) {
      const frame = await device.frames.next();
      const message = await device.messages.next();
      assert.deepEqual(Object.keys(frame).sort(), ['data', 'n']);
      sizes.add(frame.data.length);
      numbers.push(frame.n);
      wire.push(Buffer.from(frame.data, 'base64url'));
      await assert.rejects(stranger.open(frame)); // alta cheie: nu se deschide
      if (message.type === 'end') break;

      const digit = pulses(message.payload.pattern);
      digits.add(digit);
      clock.time += playMs(digit) + 400;
      reply = (await app.api('POST', `/sessions/${sid}/probes/haptic/submit`, { digit })).body;
    }
    assert.equal(reply.result.verdict, 'human');
  }

  // si starea dispozitivului (cu codul de legare) vine tot ca un cadru criptat, la fel de lung
  const state = await stranger.stateFrames.next();
  assert.deepEqual(Object.keys(state).sort(), ['data', 'n']);
  sizes.add(state.data.length);
  wire.push(Buffer.from(state.data, 'base64url'));

  assert.ok(digits.size >= 3, 'au trecut cifre diferite');
  // cifra 1, cifra 5 si sfarsitul probei arata la fel: un singur bloc plus eticheta AES-GCM
  assert.deepEqual([...sizes], [Math.ceil(((FRAME_BYTES + 16) * 4) / 3)]);
  // starile si mesajele probelor impart acelasi numar de cadru (o stare vine si la mutarea pe
  // alta sesiune): impreuna dau 1, 2, 3..., deci nicio pereche (cheie, iv) nu se repeta
  assert.ok(numbers.every((n, index) => index === 0 || n > numbers[index - 1]));
  const all = [...numbers];
  while (device.stateFrames.count() > 0) {
    const sent = await device.stateFrames.next();
    sizes.add(sent.data.length);
    wire.push(Buffer.from(sent.data, 'base64url'));
    all.push(sent.n);
  }
  all.sort((a, b) => a - b);
  assert.deepEqual(all, all.map((_, index) => index + 1));
  assert.deepEqual([...sizes], [Math.ceil(((FRAME_BYTES + 16) * 4) / 3)]);
  const bytes = Buffer.concat(wire);
  for (const leak of ['pattern', 'haptic', 'windowMs', '"paired"', '"code"']) assert.equal(bytes.includes(leak), false, leak);
});

test('un cadru se deschide doar ca evenimentul pentru care a fost făcut', async () => {
  const keys = await generateDeviceKey();
  const server = createHandshake(parsePublicKey(await publicKeyOf(keys)).raw);
  const device = await answerChallenge(keys, { ...server.challenge, enrolled: true });
  const state = { paired: false, code: 'ABCD', name: 'Telefon' };
  const play = { probe: 'haptic', type: 'play', payload: { pattern: [0, 1500, 130] } };

  // o stare prezentata ca mesaj de proba nu se deschide; ca stare, da
  const sealedState = server.seal('device:state', state);
  await assert.rejects(device.open('probe', sealedState));
  assert.deepEqual(await device.open('device:state', sealedState), state);

  // si invers: un mesaj de proba nu poate fi citit ca stare (adica drept ceva ce se afiseaza)
  const sealedPlay = server.seal('probe', play);
  await assert.rejects(device.open('device:state', sealedPlay));
  await assert.rejects(device.open('altceva', sealedPlay));
  assert.deepEqual(await device.open('probe', sealedPlay), play);
});

test('atac: un cadru reluat sau modificat e aruncat de dispozitiv', async (t) => {
  const { app, id, device, clock } = await setup(t);
  await app.api('POST', `/sessions/${id}/probes/haptic/start`);
  const frame = await device.frames.next();
  const first = await device.messages.next();
  assert.equal(first.type, 'play');

  await assert.rejects(device.open(frame)); // acelasi cadru, a doua oara
  const flipped = (frame.data[0] === 'A' ? 'B' : 'A') + frame.data.slice(1);
  await assert.rejects(device.open({ n: frame.n + 1, data: flipped }));
  await assert.rejects(device.open({ n: frame.n + 1, data: frame.data })); // acelasi continut, alt numar
  await assert.rejects(device.open({ n: 'x', data: frame.data }));

  // canalul merge mai departe pentru cadrele adevarate
  const digit = pulses(first.payload.pattern);
  clock.time += playMs(digit) + 400;
  await app.api('POST', `/sessions/${id}/probes/haptic/submit`, { digit });
  assert.equal((await device.messages.next()).payload.step, 2);
});

test('înscrierea ține după repornire; un dispozitiv șters din listă e refuzat', async (t) => {
  const first = await boot(t);
  const device = await first.device();
  const listFile = path.join(first.dataDir, 'devices.json');
  const list = JSON.parse(await readFile(listFile, 'utf8'));
  assert.equal(list.length, 1);
  assert.deepEqual(Object.keys(list[0]).sort(), ['enrolledAt', 'id', 'name', 'publicKey']);
  assert.equal(list[0].publicKey, await publicKeyOf(device.keys));
  if (process.platform !== 'win32') {
    for (const file of [listFile, path.join(first.dataDir, 'device-key')]) {
      assert.equal((await stat(file)).mode & 0o777, 0o600, file);
    }
  }

  // alt proces de server pe aceleasi date: aceeasi cheie de inscriere, aceleasi dispozitive
  const second = await boot(t, { dataDir: first.dataDir });
  assert.equal(second.config.deviceKey, first.config.deviceKey);
  const back = await second.device({}, { keys: device.keys, enrollKey: null });
  assert.match(back.code, /^[A-Z2-9]{4}$/);

  // scos din lista: refuzat la urmatoarea conectare, fara repornirea serverului
  await writeFile(listFile, '[]');
  await assert.rejects(second.device({}, { keys: device.keys, enrollKey: null }), /not_enrolled/);
});

test('atac: ghicitul e frânat pe dispozitiv, oricâte sesiuni noi ar porni programul', async (t) => {
  const { app, id, device, clock } = await setup(t, { deviceFreeRuns: 2 });
  const start = (sid) => app.api('POST', `/sessions/${sid}/probes/haptic/start`);
  /** O proba pornita si pierduta: programul nu simte nimic si lasa timpul sa treaca. */
  const lose = async (sid) => {
    assert.equal((await start(sid)).status, 200);
    await device.messages.next();
    clock.time += WINDOW_MS + 1;
    await app.api('POST', `/sessions/${sid}/probes/haptic/submit`, { digit: 1 });
    assert.equal((await device.messages.next()).type, 'end');
  };

  await lose(id);
  await lose(id);
  const blocked = await start(id);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error, 'device_cooldown');
  // pauza nu costa o incercare, iar o sesiune noua nu o sterge
  assert.equal((await app.api('GET', `/sessions/${id}`)).body.probes.find((probe) => probe.id === 'haptic').attemptsLeft, 1);
  const next = await app.session({ previous: id });
  assert.equal((await start(next.id)).body.error, 'device_cooldown');

  // dupa pauza merge o proba; daca e pierduta si ea, pauza urmatoare e dubla
  clock.time += 30_000;
  await lose(next.id);
  clock.time += 30_000;
  assert.equal((await start(next.id)).body.error, 'device_cooldown');
  clock.time += 30_000;

  // un om care trece proba sterge numaratoarea
  assert.equal((await passHaptic(app, next.id, device, clock)).result.verdict, 'human');
  const fresh = await app.session({ previous: next.id });
  assert.equal((await start(fresh.id)).status, 200);
});

test('atac: codul de legare nu poate fi ghicit din multe sesiuni', async (t) => {
  const app = await boot(t, { pairsPerMinute: 3 });
  const device = await app.device();
  for (const code of ['AAAA', 'BBBB', 'CCCC']) {
    const { id } = await app.session();
    assert.equal((await app.api('POST', `/sessions/${id}/device`, { code })).status, 404);
  }
  // a patra incercare de pe aceeasi adresa e oprita, chiar cu codul bun si o sesiune noua
  const { id } = await app.session();
  const refused = await app.api('POST', `/sessions/${id}/device`, { code: device.code });
  assert.equal(refused.status, 429);
  assert.equal(refused.body.error, 'too_many_pair_tries');
});
