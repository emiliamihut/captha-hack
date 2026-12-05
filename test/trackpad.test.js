import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { Server } from 'socket.io';
import { createHandshake, parsePublicKey } from '../server/channel.js';
import { CODE_LENGTH, digitPattern, playMs } from '../shared/haptic.js';
import { HELPER_APP } from '../shared/local-helper.js';
import { boot, pulses, wait } from './helpers.js';
import { BUILD_MS, askHelper, cache, freePort, lines, root, skip, tempDir } from './trackpad-tools.js';

// Helperul de trackpad adevarat, cap-coada, cu playerul compilat pentru teste (-D DRYRUN):
// face toata criptografia, dar scrie tiparul pe stderr in loc sa miste trackpadul.

const helper = path.join(root, 'helpers', 'trackpad', 'trackpad.js');
const dryPlayer = path.join(cache, 'trackpad-player-dryrun');

/** Porneste helperul adevarat catre `url`. `env` se adauga peste un mediu fara chei. */
function startHelper(t, url, env) {
  // TRACKPAD_PORT 0: legarea din pagina asculta pe un port liber, nu pe cel al helperului adevarat
  const clean = { ...process.env, TRACKPAD_DRYRUN: '1', TRACKPAD_PORT: '0' };
  delete clean.DEVICE_KEY;
  delete clean.VERIFY_URL;
  const child = spawn(process.execPath, [helper, url], { env: { ...clean, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const exited = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
  t.after(() => child.kill('SIGKILL'));
  return { child, exited, out: lines(child.stdout), err: lines(child.stderr) };
}

test('trackpad: helperul se înscrie, primește cifrele criptate și omul trece proba', { skip }, async (t) => {
  const clock = { time: 1_000_000 };
  const app = await boot(t, { now: () => clock.time });
  const state = await tempDir(t);
  const env = { TRACKPAD_STATE: state, DATA_DIR: await tempDir(t) };

  const first = startHelper(t, app.url, { ...env, DEVICE_KEY: app.config.deviceKey });
  const [, code] = await first.out.find(/tastează codul (\w{4}) /, BUILD_MS);
  assert.equal(app.enrollment.count(), 1);

  const { id } = await app.session();
  assert.equal((await app.api('POST', `/sessions/${id}/device`, { code })).status, 200);
  await first.out.find(/Legat de o sesiune/);
  for (let tries = 0; !(await app.api('GET', `/sessions/${id}`)).body.device.ready; tries += 1) {
    assert.ok(tries < 100, 'helperul nu a ajuns pregătit');
    await wait(20);
  }

  let reply = (await app.api('POST', `/sessions/${id}/probes/haptic/start`)).body;
  for (let step = 1; step <= CODE_LENGTH; step += 1) {
    // ce ar fi redat trackpadul; doar playerul a putut deschide cadrul
    const [, played] = await first.err.find(/^dryrun (\[.*\])$/);
    const digit = pulses(JSON.parse(played));
    assert.deepEqual(JSON.parse(played), digitPattern(digit));
    await first.out.find(new RegExp(`^Cifra ${step} din ${CODE_LENGTH}: simte`));
    clock.time += playMs(digit) + 400;
    reply = (await app.api('POST', `/sessions/${id}/probes/haptic/submit`, { digit })).body;
  }
  assert.equal(reply.result.verdict, 'human');
  await first.out.find(/Proba s-a încheiat/);

  // helperul (Node) nu a vazut si nu a scris niciun tipar: in terminal apare doar pasul
  assert.equal(first.out.seen.some((line) => /\[|\b1500\b|\b130\b/.test(line)), false, first.out.seen.join('\n'));

  // cheia privata sta in fisierul playerului, nu la server
  const saved = JSON.parse(await readFile(path.join(state, 'trackpad-key.json'), 'utf8'));
  assert.equal(saved.store, 'file'); // playerul de test nu foloseste Secure Enclave
  const enrolled = JSON.parse(await readFile(path.join(app.dataDir, 'devices.json'), 'utf8'));
  assert.equal(enrolled[0].name, 'Trackpad MacBook');
  assert.equal(JSON.stringify(enrolled).includes(saved.key), false);

  // repornit fara cheia de inscriere: e deja inscris si revine in aceeasi sesiune
  first.child.kill('SIGTERM');
  await first.exited;
  const again = startHelper(t, app.url, env);
  await again.out.find(/Legat de o sesiune/, 20_000);
  assert.equal(app.enrollment.count(), 1);
});

test('trackpad: pagina serverului leagă helperul de pe același Mac fără cod; alte pagini nu pot', { skip }, async (t) => {
  const app = await boot(t);
  const port = await freePort();
  const env = { TRACKPAD_STATE: await tempDir(t), DATA_DIR: await tempDir(t), DEVICE_KEY: app.config.deviceKey, TRACKPAD_PORT: String(port) };
  const run = startHelper(t, app.url, env);
  await run.out.find(/alege „Pe acest laptop”/, BUILD_MS);

  const page = app.url; // de unde vine pagina de verificare
  const { id } = await app.session();
  const pairLink = async () => (await app.api('POST', `/sessions/${id}/pair-link`)).body.token;
  const device = async () => (await app.api('GET', `/sessions/${id}`)).body.device;

  // pagina serverului afla ca helperul e pornit; merge si cu celalalt nume al serverului local
  const seen = await askHelper(port, 'GET', '/', { origin: page });
  assert.equal(seen.status, 200);
  assert.deepEqual(seen.body, { app: HELPER_APP, connected: true, paired: false });
  assert.equal(seen.headers['access-control-allow-origin'], page);
  assert.equal((await askHelper(port, 'GET', '/', { origin: page.replace('127.0.0.1', 'localhost') })).status, 200);
  const preflight = await askHelper(port, 'OPTIONS', '/pair', { origin: page });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers['access-control-allow-headers'], /content-type/i);

  // alt site deschis in acelasi browser, o cerere fara origine, un nume strain indreptat spre
  // acest Mac: niciuna nu primeste raspuns si nu leaga nimic, nici cu un token bun
  const token = await pairLink();
  const strangers = [
    { origin: 'https://alt-site.example' },
    { origin: `http://127.0.0.1:${port}` },
    {},
    { origin: page, host: `alt-site.example:${port}` },
  ];
  for (const from of strangers) {
    for (const [method, route, body] of [['GET', '/'], ['OPTIONS', '/pair'], ['POST', '/pair', { token }]]) {
      const refused = await askHelper(port, method, route, { ...from, body });
      assert.equal(refused.status, 403, JSON.stringify({ from, method }));
      assert.equal(refused.headers['access-control-allow-origin'], undefined);
      assert.equal(refused.body, null);
    }
  }
  assert.equal(await device(), null);

  // serverul decide: un token inventat sau lipsa nu leaga nimic
  const invented = await askHelper(port, 'POST', '/pair', { origin: page, body: { token: 'nu-exista' } });
  assert.deepEqual([invented.status, invented.body], [409, { ok: false, error: 'pair_link_expired' }]);
  assert.equal((await askHelper(port, 'POST', '/pair', { origin: page, body: {} })).status, 400);
  assert.equal((await askHelper(port, 'GET', '/altceva', { origin: page })).status, 404);
  assert.equal(await device(), null);

  // tokenul sesiunii, trimis de pagina serverului: trackpadul e legat, fara niciun cod
  const paired = await askHelper(port, 'POST', '/pair', { origin: page, body: { token } });
  assert.deepEqual([paired.status, paired.body], [200, { ok: true }]);
  assert.equal((await device()).name, 'Trackpad MacBook');
  await run.out.find(/Legat de o sesiune/);
  assert.equal((await askHelper(port, 'GET', '/', { origin: page })).body.paired, true);

  // tokenul merge o singura data, si doar pentru sesiunea lui
  const again = await askHelper(port, 'POST', '/pair', { origin: page, body: { token } });
  assert.deepEqual([again.status, again.body], [409, { ok: false, error: 'pair_link_expired' }]);

  // pe aici nu trece nicio cifra: o proba pornita acum ajunge tot doar la player
  assert.equal((await app.api('POST', `/sessions/${id}/probes/haptic/start`)).status, 200);
  await run.err.find(/^dryrun /);
  assert.equal(run.out.seen.some((line) => /\[|\b1500\b|\b130\b/.test(line)), false, run.out.seen.join('\n'));
});

test('trackpad: fără cheia de înscriere sau cu una greșită, helperul e refuzat', { skip }, async (t) => {
  const app = await boot(t);
  const env = { TRACKPAD_STATE: await tempDir(t), DATA_DIR: await tempDir(t) };

  const unknown = startHelper(t, app.url, env);
  await unknown.err.find(/nu cunoaște încă trackpadul/, BUILD_MS);
  assert.equal(await unknown.exited, 1);

  const wrong = startHelper(t, app.url, { ...env, DEVICE_KEY: 'o-cheie-care-nu-e-a-serverului' });
  await wrong.err.find(/Cheia de înscriere e greșită/, 20_000);
  assert.equal(await wrong.exited, 1);
  assert.equal(app.enrollment.count(), 0);
});

test('trackpad: două saluturi suprapuse: helperul răspunde doar la ultimul, cu dovada lui', { skip }, async (t) => {
  // un server care saluta de doua ori la rand, ca la o reconectare dubla in timpul unei cifre
  const http = createServer();
  const io = new Server(http);
  await new Promise((resolve) => http.listen(0, '127.0.0.1', resolve));
  t.after(() => io.close());

  const greeted = new Promise((resolve) => {
    io.on('connection', (socket) => {
      const key = parsePublicKey(socket.handshake.auth.publicKey);
      const first = createHandshake(key.raw);
      const second = createHandshake(key.raw);
      const acks = [];
      socket.emit('device:challenge', { ...first.challenge, enrolled: true }, (reply) => acks.push(['first', reply]));
      socket.emit('device:challenge', { ...second.challenge, enrolled: true }, (reply) => {
        acks.push(['second', reply]);
        setTimeout(() => resolve({ socket, acks, first, second }), 200); // timp si pentru un raspuns ratacit
      });
    });
  });

  const env = { TRACKPAD_STATE: await tempDir(t), DATA_DIR: await tempDir(t) };
  const run = startHelper(t, `http://127.0.0.1:${http.address().port}`, env);
  const { socket, acks, first, second } = await greeted;
  assert.deepEqual(acks.map(([name]) => name), ['second']);
  assert.equal(second.proves(acks[0][1]), true);
  assert.equal(first.proves(acks[0][1]), false);

  // playerul tine cheile celui de-al doilea salut: cadrele lui se deschid
  const play = { probe: 'haptic', type: 'play', payload: { step: 1, of: CODE_LENGTH, pattern: digitPattern(3), windowMs: 1 } };
  socket.emit('probe', second.seal('probe', play));
  await run.err.find(/^dryrun /);
});

test('trackpad: playerul deschide doar cadrele serverului, o singură dată, și nu spune ce a redat', { skip }, async (t) => {
  assert.ok(existsSync(dryPlayer), 'playerul de test se compilează în primul test din fișier');
  const dir = await tempDir(t);
  const child = spawn(dryPlayer, [path.join(dir, 'key.json')], { stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => child.kill('SIGKILL'));
  const out = lines(child.stdout);
  const err = lines(child.stderr);
  const tell = (command) => child.stdin.write(`${JSON.stringify(command)}\n`);
  const play = (digit, step = 1) => ({ probe: 'haptic', type: 'play', payload: { step, of: CODE_LENGTH, pattern: digitPattern(digit), windowMs: 1 } });

  /** Urmatoarea linie JSON a playerului care are campul dat. */
  const said = async (field) => JSON.parse((await out.find(new RegExp(`"${field}"`))).input);

  const ready = await said('ready');
  const key = parsePublicKey(ready.publicKey);
  assert.ok(key, 'cheia publică e un punct P-256');

  /** Un cadru de la `handshake`, dat playerului ca evenimentul `as` (implicit cel adevarat). */
  const frame = (handshake, event, message, as = event) => ({ op: 'frame', event: as, ...handshake.seal(event, message) });

  // un cadru inainte de salut nu are cu ce fi deschis
  const early = createHandshake(key.raw);
  tell(frame(early, 'probe', play(3)));
  await err.find(/cadru ignorat/);

  // salutul serverului: playerul dovedeste ca are cheia privata
  const server = createHandshake(key.raw);
  tell({ op: 'hello', nonce: server.challenge.nonce, key: server.challenge.key });
  assert.equal(server.proves(await said('proof')), true);

  // starea vine tot criptata; helperul primeste din ea doar daca e legat si codul de legare
  tell(frame(server, 'device:state', { paired: false, code: 'AB2D', name: 'Trackpad MacBook' }));
  assert.deepEqual(await said('state'), { state: { paired: false, code: 'AB2D' } });
  tell(frame(server, 'device:state', { paired: true, code: null, name: 'x' }));
  assert.deepEqual(await said('state'), { state: { paired: true } });
  // un "cod" care nu arata a cod nu trece spre helper
  tell(frame(server, 'device:state', { paired: false, code: '[0,1500,130]' }));
  assert.deepEqual(await said('state'), { state: { paired: false } });

  const played = frame(server, 'probe', play(4, 2));
  tell(played);
  assert.deepEqual(JSON.parse((await err.find(/^dryrun (.*)$/))[1]), digitPattern(4));
  // catre helper pleaca doar pasul
  assert.deepEqual(await said('event'), { event: 'play', step: 2, of: CODE_LENGTH });

  // reluat, modificat, facut pentru alt salut, tipar prea lung: toate aruncate
  tell(played);
  await err.find(/cadru ignorat/);
  const next = frame(server, 'probe', play(2));
  tell({ ...next, data: (next.data[0] === 'A' ? 'B' : 'A') + next.data.slice(1) });
  await err.find(/cadru ignorat/);
  tell(frame(early, 'probe', play(5)));
  await err.find(/cadru ignorat/);
  tell(frame(server, 'probe', { probe: 'haptic', type: 'play', payload: { pattern: [30_000] } }));
  await err.find(/tipar ignorat/);
  // un mesaj de proba dat drept stare (ca sa fie scris pentru helper) nu se deschide; nici invers
  tell(frame(server, 'probe', play(5), 'device:state'));
  await err.find(/cadru ignorat/);
  tell(frame(server, 'device:state', { paired: false, code: 'ZZZZ' }, 'probe'));
  await err.find(/cadru ignorat/);
  tell({ ...frame(server, 'probe', play(1)), event: 'altceva' });
  await err.find(/cadru ignorat/);
  tell({ op: 'hello', nonce: 'scurt', key: server.challenge.key });
  assert.deepEqual(await said('error'), { error: 'bad_challenge' });

  // un salut nou merge, iar dupa el cadrele vechi nu mai sunt bune
  const fresh = createHandshake(key.raw);
  tell({ op: 'hello', nonce: fresh.challenge.nonce, key: fresh.challenge.key });
  assert.equal(fresh.proves(await said('proof')), true);
  tell(frame(server, 'probe', play(1)));
  await err.find(/cadru ignorat/);
  tell(frame(fresh, 'probe', { probe: 'haptic', type: 'end', payload: {} }));
  assert.deepEqual(await said('event'), { event: 'end' });

  // nimic din ce a scris playerul pentru helper nu contine un tipar
  assert.equal(out.seen.some((line) => line.includes('pattern') || line.includes('1500') || line.includes('ZZZZ')), false);
  assert.equal(err.seen.filter((line) => line.startsWith('dryrun')).length, 1);
});
