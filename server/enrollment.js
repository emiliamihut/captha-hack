import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Dispozitivele inscrise: doar ele primesc cifrele probei haptice.
//   data/devices.json   lista cheilor publice; o intrare stearsa = dispozitiv scos
//   data/device-key     cheia de inscriere, facuta la prima pornire daca DEVICE_KEY lipseste
// Lista se citeste la fiecare conectare, deci o schimbare nu cere repornire.

const MAX_DEVICES = 200;
const MIN_KEY_LENGTH = 16;

export function createEnrollment({ dataDir, deviceKey }) {
  const listFile = path.join(dataDir, 'devices.json');
  const keyFile = path.join(dataDir, 'device-key');

  /** Scrie fisierul intreg sau deloc, citibil doar de utilizatorul serverului. */
  function writePrivate(file, text) {
    mkdirSync(dataDir, { recursive: true });
    const draft = `${file}.${randomBytes(4).toString('hex')}.tmp`;
    writeFileSync(draft, text, { mode: 0o600 });
    renameSync(draft, file);
  }

  function loadKey() {
    try {
      const saved = readFileSync(keyFile, 'utf8').trim();
      if (saved.length >= MIN_KEY_LENGTH) return saved;
    } catch {
      // lipseste: o facem acum
    }
    const made = randomBytes(24).toString('base64url');
    writePrivate(keyFile, `${made}\n`);
    return made;
  }

  /** Un fisier lipsa sau stricat inseamna niciun dispozitiv inscris. */
  function list() {
    try {
      const saved = JSON.parse(readFileSync(listFile, 'utf8'));
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  return {
    /** Cheia de inscriere: din DEVICE_KEY sau din data/device-key. */
    key: deviceKey || loadKey(),
    /** false = cheia din DEVICE_KEY e prea scurta ca sa reziste la ghicit. */
    strongKey: !deviceKey || deviceKey.length >= MIN_KEY_LENGTH,

    has: (key) => list().some((item) => item.id === key.id && item.publicKey === key.text),

    /** Intoarce false daca lista e plina. */
    add(key, name) {
      const devices = list();
      if (devices.length >= MAX_DEVICES) return false;
      devices.push({ id: key.id, name, publicKey: key.text, enrolledAt: new Date().toISOString() });
      writePrivate(listFile, `${JSON.stringify(devices, null, 2)}\n`);
      return true;
    },

    count: () => list().length,
  };
}
