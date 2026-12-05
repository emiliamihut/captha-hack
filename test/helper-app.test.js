import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { CODE_LENGTH, digitPattern, playMs } from '../shared/haptic.js';
import { HELPER_APP } from '../shared/local-helper.js';
import { boot, pulses, wait } from './helpers.js';
import { askHelper, buildSwift, cache, freePort, lines, root, skip, tempDir } from './trackpad-tools.js';

// Aplicatia helper (helpers/trackpad/app), cap-coada, fara ferestre: raspunsurile omului vin
// din mediu, iar playerul e cel de test (-D DRYRUN), care scrie tiparul pe stderr.
// Doar binarul de test (-D TESTHOOKS) asculta de mediu; aplicatia impachetata intreaba omul.

const appDir = path.join(root, 'helpers', 'trackpad', 'app');
const appBinary = path.join(cache, 'trackpad-app-test');
const dryPlayer = path.join(cache, 'trackpad-player-dryrun');

function build() {
  buildSwift(dryPlayer, [path.join(root, 'helpers', 'trackpad', 'player.swift')], ['-D', 'DRYRUN']);
  const sources = readdirSync(appDir).filter((name) => name.endsWith('.swift')).map((name) => path.join(appDir, name));
  buildSwift(appBinary, sources, ['-D', 'TESTHOOKS']);
}

/** Porneste aplicatia fara ferestre. `env`: ESTIUMAN_APPROVE, DEVICE_KEY, TRACKPAD_STATE. */
async function startApp(t, env) {
  const port = await freePort();
  const clean = { ...process.env, ESTIUMAN_HEADLESS: '1', ESTIUMAN_PLAYER: dryPlayer, TRACKPAD_PORT: String(port) };
  delete clean.DEVICE_KEY;
  delete clean.ESTIUMAN_APPROVE;
  const child = spawn(appBinary, [], { env: { ...clean, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const exited = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
  t.after(() => child.kill('SIGKILL'));
  const run = { child, exited, port, out: lines(child.stdout), err: lines(child.stderr) };
  await run.out.find(/Aștept pagina de verificare|Conectat la/, 20_000);
  return run;
}

test('aplicația helper: serverul o dă la descărcare doar dacă a fost construită', async (t) => {
  // intr-un dosar cu punct, ca arhiva adevarata (node_modules/.cache)
  const folder = path.join(await tempDir(t), '.cache');
  const helperAppFile = path.join(folder, 'helper.zip');
  const app = await boot(t, { helperAppFile });

  assert.equal((await app.api('GET', '/info')).body.helperApp, false);
  assert.equal((await fetch(`${app.url}/download/helper-mac.zip`)).status, 404);

  await mkdir(folder);
  await writeFile(helperAppFile, 'arhiva de test');
  assert.equal((await app.api('GET', '/info')).body.helperApp, true);
  const reply = await fetch(`${app.url}/download/helper-mac.zip`);
  assert.equal(reply.status, 200);
  assert.equal(reply.headers.get('content-disposition'), 'attachment; filename=EstiUman-Helper-mac.zip');
  assert.equal(reply.headers.get('content-type'), 'application/zip');
  assert.equal(await reply.text(), 'arhiva de test');
  // ruta da un singur fisier, nu si ce mai e pe langa el
  assert.equal((await fetch(`${app.url}/download/`)).status, 404);
  assert.equal((await fetch(`${app.url}/download/..%2Fhelper.zip`)).status, 404);
});

test('aplicația helper: pagina căreia omul îi dă voie leagă trackpadul, iar proba ajunge la player', { skip }, async (t) => {
  build();
  const clock = { time: 1_000_000 };
  const app = await boot(t, { now: () => clock.time });
  const page = app.url;
  const state = await tempDir(t);
  const run = await startApp(t, { TRACKPAD_STATE: state, ESTIUMAN_APPROVE: page, DEVICE_KEY: app.config.deviceKey });

  // unei pagini inca necunoscute i se spune doar ca helperul exista
  const before = await askHelper(run.port, 'GET', '/', { origin: page });
  assert.deepEqual([before.status, before.body], [200, { app: HELPER_APP, known: false, connected: false, paired: false }]);
  assert.equal(before.headers['access-control-allow-origin'], page);
  assert.equal((await askHelper(run.port, 'OPTIONS', '/pair', { origin: page })).status, 204);
  assert.equal(app.enrollment.count(), 0);

  // omul da voie paginii: aplicatia se conecteaza la serverul ei, se inscrie si se leaga
  const { id } = await app.session();
  const { token } = (await app.api('POST', `/sessions/${id}/pair-link`)).body;
  const paired = await askHelper(run.port, 'POST', '/pair', { origin: page, body: { token } });
  assert.deepEqual([paired.status, paired.body], [200, { ok: true }]);
  assert.equal(app.enrollment.count(), 1);
  await run.out.find(/Legat de o sesiune/);
  for (let tries = 0; !(await app.api('GET', `/sessions/${id}`)).body.device?.ready; tries += 1) {
    assert.ok(tries < 100, 'aplicația nu a ajuns pregătită');
    await wait(20);
  }
  assert.equal((await app.api('GET', `/sessions/${id}`)).body.device.name, 'Trackpad MacBook');
  const after = await askHelper(run.port, 'GET', '/', { origin: page });
  assert.deepEqual(after.body, { app: HELPER_APP, known: true, connected: true, paired: true });
  // serverul local are doua nume, iar pagina poate fi deschisa cu oricare
  assert.equal((await askHelper(run.port, 'GET', '/', { origin: page.replace('127.0.0.1', 'localhost') })).body.known, true);

  // proba intreaga: cifrele ajung doar la player
  let reply = (await app.api('POST', `/sessions/${id}/probes/haptic/start`)).body;
  for (let step = 1; step <= CODE_LENGTH; step += 1) {
    const [, played] = await run.err.find(/^dryrun (\[.*\])$/);
    const digit = pulses(JSON.parse(played));
    assert.deepEqual(JSON.parse(played), digitPattern(digit));
    await run.out.find(new RegExp(`^Cifra ${step} din ${CODE_LENGTH}: simte`));
    clock.time += playMs(digit) + 400;
    reply = (await app.api('POST', `/sessions/${id}/probes/haptic/submit`, { digit })).body;
  }
  assert.equal(reply.result.verdict, 'human');
  await run.out.find(/Proba s-a încheiat/);
  assert.equal(run.out.seen.some((line) => /\[|\b1500\b|\b130\b/.test(line)), false, run.out.seen.join('\n'));

  // aplicatia tine minte serverul, nu si cheia de inscriere
  assert.deepEqual(JSON.parse(await readFile(path.join(state, 'server.json'), 'utf8')), { server: page });
  const saved = await readFile(path.join(state, 'server.json'), 'utf8');
  assert.equal(saved.includes(app.config.deviceKey), false);

  // repornita fara nimic din mediu: revine singura la acelasi server, in aceeasi sesiune
  run.child.kill('SIGTERM');
  await run.exited;
  const again = await startApp(t, { TRACKPAD_STATE: state });
  await again.out.find(/Legat de o sesiune/, 20_000);
  assert.equal(app.enrollment.count(), 1);
  assert.equal((await askHelper(again.port, 'GET', '/', { origin: page })).body.paired, true);

  // alta pagina, careia omul nu ii da voie: nu primeste trackpadul si nu schimba serverul
  const other = await askHelper(again.port, 'POST', '/pair', { origin: 'https://alt-site.example', body: { token: 'orice' } });
  assert.deepEqual([other.status, other.body], [403, { ok: false, error: 'denied' }]);
  assert.equal((await askHelper(again.port, 'GET', '/', { origin: 'https://alt-site.example' })).status, 403);
  assert.equal((await askHelper(again.port, 'GET', '/', { origin: page })).body.paired, true);
});

test('aplicația helper: fără voia omului sau fără cheia de înscriere nu se leagă nimic', { skip }, async (t) => {
  build();
  const app = await boot(t);
  const page = app.url;
  const { id } = await app.session();
  const pairLink = async () => (await app.api('POST', `/sessions/${id}/pair-link`)).body.token;
  const device = async () => (await app.api('GET', `/sessions/${id}`)).body.device;

  // omul refuza pagina: aplicatia nu se conecteaza nicaieri si nu tine minte nimic
  const stateA = await tempDir(t);
  const refusing = await startApp(t, { TRACKPAD_STATE: stateA, DEVICE_KEY: app.config.deviceKey });
  const denied = await askHelper(refusing.port, 'POST', '/pair', { origin: page, body: { token: await pairLink() } });
  assert.deepEqual([denied.status, denied.body], [403, { ok: false, error: 'denied' }]);
  assert.equal((await askHelper(refusing.port, 'GET', '/', { origin: page })).status, 403); // refuzata pana la repornire
  assert.equal(existsSync(path.join(stateA, 'server.json')), false);

  // cereri care nu vin de la o pagina, sau nu sunt trimise chiar acestui Mac
  const fresh = await startApp(t, { TRACKPAD_STATE: await tempDir(t), ESTIUMAN_APPROVE: page });
  for (const from of [{}, { origin: 'null' }, { origin: `${page}/cale` }, { origin: page, host: `alt-site.example:${fresh.port}` }]) {
    const refused = await askHelper(fresh.port, 'GET', '/', from);
    assert.equal(refused.status, 403, JSON.stringify(from));
    assert.equal(refused.headers['access-control-allow-origin'], undefined);
  }
  assert.equal((await askHelper(fresh.port, 'POST', '/pair', { origin: page, body: {} })).status, 400);
  assert.equal((await askHelper(fresh.port, 'GET', '/altceva', { origin: page })).status, 404);
  // o cerere prea mare e refuzata fara sa fie citita pana la capat
  const big = await askHelper(fresh.port, 'POST', '/pair', { origin: page, body: { token: 'x'.repeat(5000) } });
  assert.equal(big.status, 413);

  // pagina are voie, dar omul nu are cheia de inscriere: serverul nu primeste Mac-ul
  const keyless = await askHelper(fresh.port, 'POST', '/pair', { origin: page, body: { token: await pairLink() } });
  assert.deepEqual([keyless.status, keyless.body], [409, { ok: false, error: 'not_enrolled' }]);

  // cu o cheie gresita, la fel
  const wrong = await startApp(t, { TRACKPAD_STATE: await tempDir(t), ESTIUMAN_APPROVE: page, DEVICE_KEY: 'x'.repeat(32) });
  const badKey = await askHelper(wrong.port, 'POST', '/pair', { origin: page, body: { token: await pairLink() } });
  assert.deepEqual([badKey.status, badKey.body], [409, { ok: false, error: 'bad_enroll_key' }]);

  assert.equal(app.enrollment.count(), 0);
  assert.equal(await device(), null);
});
