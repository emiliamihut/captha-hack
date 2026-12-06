// Brightness local dev launcher
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { release } from 'node:os';
import { randomBytes } from 'node:crypto';
import { MISSING, projectPython } from './python.js';

const posix = process.platform !== 'win32';
const linux = process.platform === 'linux';
const macOS = process.platform === 'darwin';
const wsl = linux && /microsoft|wsl/i.test(release());
const hasBrightnessHelper = linux || macOS || !posix;
const port = process.env.PORT || '3000';
const localEnv = { ...process.env, BRIGHTNESS_LOCAL_TOKEN: randomBytes(32).toString('hex') };
// The server is Python (python -m server), run from the project's .venv.
const python = projectPython();
if (!python) {
  console.error(MISSING);
  process.exit(1);
}
const server = spawn(python, ['-u', '-m', 'server'], {
  stdio: ['ignore', 'pipe', 'inherit'], detached: posix, env: localEnv,
});
let helper, opened = false, stopping = false;
let exitCode = 0;
function signal(child, group = false) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  try { if (group && posix) process.kill(-child.pid, 'SIGTERM'); else child.kill('SIGTERM'); } catch {}
}
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  exitCode = code;
  clearTimeout(startTimer);
  if (helper?.connected) {
    console.log('Oprire helper; astept restaurarea luminozitatii...');
    // Let the helper cancel and restore before closing the server.
    helper.send('stop', error => { if (error) console.error('Oprire helper:', error.message); });
  } else signal(server, true);
}
function openLink(line) {
  if (opened || stopping || process.env.NO_OPEN === '1') return;
  const match = line.match(/Deschide pagina: (http:\/\/[^\s]+)/);
  if (!match) return;
  let url;
  try { url = new URL(match[1]); } catch { return; }
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.port !== port || (url.hash && !/^#code=[A-Za-z0-9]{4}$/.test(url.hash))) return;
  url.pathname = '/';
  url.hash = '';
  opened = true;
  const opener = macOS ? 'open' : !posix ? 'explorer.exe' : wsl ? 'cmd.exe' : 'xdg-open';
  const args = wsl ? ['/d', '/c', 'start', '', url.href] : [url.href];
  const child = spawn(opener, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.log('Deschide manual linkul afisat de helper.'));
  child.unref();
}
function startHelper() {
  if (helper || stopping || !hasBrightnessHelper) return;
  console.log('Pornesc automat helperul Brightness...');
  helper = spawn(process.execPath, ['helpers/brightness/brightness.js', 'http://127.0.0.1:' + port], {
    stdio: ['ignore', 'pipe', 'inherit', 'ipc'], detached: true, windowsHide: true, env: localEnv,
  });
  const lines = createInterface({ input: helper.stdout });
  lines.on('line', line => { console.log(line); openLink(line); });
  helper.on('error', err => console.error('Helper Brightness:', err.message));
  helper.on('close', code => {
    if (stopping) signal(server, true);
    else console.log('Helperul Brightness s-a oprit (' + code + '). Serverul ramane disponibil.');
  });
}
const lines = createInterface({ input: server.stdout });
lines.on('line', line => {
  console.log(line);
  if (line.includes('Serviciul de verificare a pornit.')) {
    clearTimeout(startTimer);
    startHelper();
  }
});
const startTimer = setTimeout(() => {
  console.error('Serverul nu a confirmat pornirea. Verifica portul si erorile de mai sus.');
  stop(1);
}, 90000);
server.on('error', err => { console.error(err.message); stop(1); });
server.on('close', code => {
  if (!stopping) { stop(code || 1); }
  process.exitCode = exitCode;
});
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
