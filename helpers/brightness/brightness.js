import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';
import { answerChallenge, publicKeyOf, SEALED_EVENTS, VERSION } from '../../shared/device-channel.js';
import { MAX_DIGIT, PAGE_LEASE_MS, PLAYBACK_ACK_MS } from '../../shared/brightness.js';
import { setTimeout as sleep } from 'node:timers/promises';
import { hardware } from './hardware.js';

const args = process.argv.slice(2);
let socket, activeRun;
let busy = false, stopping = false;
function abortPlayback() { activeRun?.controller.abort(); }
function stop() { stopping = true; abortPlayback(); socket?.close(); if (!busy) process.exit(0); }
if (process.send) {
  process.on('message', message => { if (message === 'stop') stop(); });
  process.once('disconnect', stop);
}

let hw;
try { hw = hardware(); await hw.check(); } catch (error) {
  console.error('Nu pot accesa luminozitatea fizică. Verifică ecranul intern, luminozitatea >=40% și permisiunile.');
  console.error(error.message); process.exit(1);
}
if (args.includes('--test')) {
  console.log('Test voluntar: o scădere moderată și revenire la valoarea inițială.');
  // Do not exit Node before the hardware finally block has had a chance to restore.
  const waitForRestore = () => console.log('Aștept revenirea luminozității.');
  process.on('SIGINT', waitForRestore); process.on('SIGTERM', waitForRestore);
  try { await hw.play(1); console.log('Test terminat.'); process.exit(0); }
  catch { console.error('Testul hardware a eșuat. Verifică și restabilește manual luminozitatea dacă este necesar.'); process.exit(1); }
}
const root = fileURLToPath(new URL('../..', import.meta.url));
const url = new URL(args.find((a) => !a.startsWith('--')) ?? process.env.VERIFY_URL ?? 'http://127.0.0.1:3000');
if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))) throw new Error('Use HTTPS or the local loopback server');
const state = process.env.BRIGHTNESS_STATE ?? path.join(homedir(), '.esti-uman');
mkdirSync(state, { recursive: true, mode: 0o700 });
const keyFile = path.join(state, 'brightness-key.json');
if (!existsSync(keyFile)) {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  writeFileSync(keyFile, JSON.stringify(privateKey.export({ format: 'jwk' })), { mode: 0o600, flag: 'wx' });
}
const jwk = JSON.parse(readFileSync(keyFile, 'utf8'));
// Validate the stored private key before importing it into WebCrypto.
createPrivateKey({ key: jwk, format: 'jwk' });
const curve = { name: 'ECDH', namedCurve: 'P-256' };
const keys = {
  privateKey: await crypto.subtle.importKey('jwk', jwk, curve, false, ['deriveBits']),
  publicKey: await crypto.subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, curve, true, []),
};
const publicKey = await publicKeyOf(keys);
const enrollmentFile = path.join(process.env.DATA_DIR ?? path.join(root, 'data'), 'device-key');
const enrollment = process.env.DEVICE_KEY ?? (['localhost','127.0.0.1'].includes(url.hostname) && existsSync(enrollmentFile) ? readFileSync(enrollmentFile, 'utf8').trim() : undefined);
console.log(`Helper de luminozitate fizică (${hw.name}). Rulează doar cu acordul utilizatorului. Ctrl+C oprește după revenirea la luminozitatea inițială.`);
socket = io(url.origin, { auth: { role: 'device', v: VERSION, publicKey, name: `Brightness (${hw.name})`, haptics: false, brightness: true, ...(['localhost', '127.0.0.1'].includes(url.hostname) && process.env.BRIGHTNESS_LOCAL_TOKEN ? { localToken: process.env.BRIGHTNESS_LOCAL_TOKEN } : {}) } });
let channel, epoch = 0;
function renew(run) {
  clearTimeout(run.timer);
  run.timer = setTimeout(() => run.controller.abort(), PAGE_LEASE_MS);
}
process.on('SIGINT', stop); process.on('SIGTERM', stop);
socket.on('disconnect', (reason) => { channel = null; epoch++; abortPlayback(); if (!stopping) { console.log('Deconectat.'); if (reason === 'io server disconnect') stop(); } });
socket.on('connect_error', (error) => console.error(`Conectare: ${error.message}`));
socket.on('device:refused', ({ error }) => console.error(`Înscriere refuzată: ${error}. Verifică DEVICE_KEY.`));
socket.on('device:challenge', async (challenge, ack) => {
  const e = ++epoch;
  try {
    const result = await answerChallenge(keys, challenge, enrollment);
    if (e !== epoch || stopping) return;
    channel = result;
    ack(result.reply);
  } catch { console.error('Negocierea criptografică a eșuat.'); stop(); }
});
for (const event of SEALED_EVENTS) socket.on(event, async (frame) => {
  const current = channel, e = epoch;
  if (!current || stopping) return;
  let msg;
  try { msg = await current.open(event, frame); } catch { console.error('Cadru invalid.'); return; }
  if (e !== epoch || stopping) return;
  if (event === 'device:state') {
    socket.emit('device:ready', {});
    if (msg.code && !msg.paired) {
      const link = new URL('/', url.origin);
      if (link.hostname === '127.0.0.1') link.hostname = 'localhost';
      if (!process.env.BRIGHTNESS_LOCAL_TOKEN) link.hash = `code=${msg.code}`;
      console.log(`Deschide pagina: ${link.href}`);
    }
    return;
  }
  if (msg.probe !== 'brightness') return;
  if (msg.type === 'cancel' || msg.type === 'lease') {
    if (activeRun?.id === msg.payload?.id && !activeRun.controller.signal.aborted) {
      if (msg.type === 'cancel') abortPlayback(); else renew(activeRun);
    }
    return;
  }
  if (msg.type !== 'play') return;
  const { id, digit } = msg.payload ?? {};
  if (typeof id !== 'string' || !Number.isInteger(digit) || digit < 1 || digit > MAX_DIGIT) return;
  if (busy) { socket.emit('device:brightness-complete', { id, ok: false }); return; }
  busy = true;
  const run = { id, controller: new AbortController(), timer: null };
  activeRun = run;
  renew(run);
  let ok = false;
  const started = performance.now();
  const deadline = setTimeout(() => run.controller.abort(), PLAYBACK_ACK_MS);
  try { await hw.play(digit, run.controller.signal); ok = !run.controller.signal.aborted; }
  catch (error) { if (!run.controller.signal.aborted) console.error('Redarea hardware a eșuat:', error.message); }
  finally {
    clearTimeout(deadline);
    // Do not emit completion immediately after the final physical pulse.
    if (!run.controller.signal.aborted) {
      const remaining = PLAYBACK_ACK_MS - (performance.now() - started);
      if (remaining < 0) ok = false;
      try { await sleep(Math.max(0, remaining), undefined, { signal: run.controller.signal }); }
      catch { ok = false; }
    }
    clearTimeout(run.timer);
    activeRun = undefined;
    busy = false;
    if (stopping) process.exit(0);
    if (e === epoch && socket.connected) socket.emit('device:brightness-complete', { id, ok });
  }
});
