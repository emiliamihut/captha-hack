import { randomBytes } from 'node:crypto';
import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Salvează date pe disc, în folderul `data/` (care nu intră în git). */
export function createStore(dataDir) {
  /** Scrie o înregistrare în `data/<kind>/<data>-<id>.json` și întoarce calea fișierului. */
  async function save(kind, record) {
    if (!/^[a-z0-9-]{1,40}$/.test(kind)) throw new Error(`Nume de folder nepermis: ${kind}`);
    const dir = path.join(dataDir, kind);
    await mkdir(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(dir, `${stamp}-${randomBytes(3).toString('hex')}.json`);
    await writeFile(file, `${JSON.stringify(record)}\n`, { flag: 'wx' });
    return file;
  }

  /** Adaugă o linie în `data/results.jsonl`: câte un verdict de probă pe rând. */
  async function logResult(entry) {
    await mkdir(dataDir, { recursive: true });
    await appendFile(path.join(dataDir, 'results.jsonl'), `${JSON.stringify(entry)}\n`);
  }

  return { save, logResult };
}
