import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

// Unelte comune testelor de trackpad: helperul din terminal si aplicatia helper.

export const root = fileURLToPath(new URL('..', import.meta.url));
export const cache = path.join(root, 'node_modules', '.cache', 'esti-uman');
const canBuild = process.platform === 'darwin' && spawnSync('swiftc', ['--version']).status === 0;
export const skip = canBuild ? false : 'are nevoie de macOS cu swiftc';
export const BUILD_MS = 240_000; // prima pornire compileaza

/** Compileaza `sources` in `output`, daca lipseste sau e mai vechi decat ele. */
export function buildSwift(output, sources, flags = []) {
  if (existsSync(output) && sources.every((file) => statSync(file).mtimeMs <= statSync(output).mtimeMs)) return;
  mkdirSync(path.dirname(output), { recursive: true });
  const draft = `${output}.${process.pid}.tmp`; // testele ruleaza in paralel: fisierul apare intreg
  execFileSync('swiftc', ['-O', ...flags, ...sources, '-o', draft], { stdio: 'inherit' });
  renameSync(draft, output);
}

/** Liniile unui flux, cu asteptare dupa urmatoarea care se potriveste. */
export function lines(stream) {
  const seen = [];
  let cursor = 0;
  let wake = () => {};
  createInterface({ input: stream }).on('line', (line) => {
    seen.push(line);
    wake();
  });
  return {
    seen,
    async find(pattern, ms = 5000) {
      const until = Date.now() + ms;
      for (;;) {
        while (cursor < seen.length) {
          const match = seen[cursor].match(pattern);
          cursor += 1;
          if (match) return match;
        }
        const left = until - Date.now();
        if (left <= 0) throw new Error(`Nicio linie ${pattern} în ${ms} ms. Am văzut:\n${seen.join('\n')}`);
        let timer;
        await new Promise((resolve) => {
          wake = resolve;
          timer = setTimeout(resolve, left);
        });
        clearTimeout(timer);
      }
    },
  };
}

export async function tempDir(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'esti-uman-trackpad-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

/** Un port liber pe acest calculator. */
export async function freePort() {
  const probe = createServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

/** O cerere catre helper, cu antetele pe care le-ar pune un browser. → { status, headers, body } */
export function askHelper(port, method, route, { origin, host, body } = {}) {
  return new Promise((resolve, reject) => {
    const headers = {};
    if (origin) headers.Origin = origin;
    if (host) headers.Host = host;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const call = request({ host: '127.0.0.1', port, method, path: route, headers }, (response) => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => (text += chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: text ? JSON.parse(text) : null }));
    });
    call.on('error', reject);
    call.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
