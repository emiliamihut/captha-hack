import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/** Secret comun doar pentru rulat local. La orice instalare reală setați SITE_SECRET. */
export const DEV_SITE_SECRET = 'secret-doar-pentru-local';

/** Portul site-ului de test (demo-site). */
export const DEMO_SITE_PORT = 4000;

function positive(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function list(name) {
  const raw = process.env[name];
  if (!raw) return undefined;
  return raw.split(',').map((item) => item.trim()).filter(Boolean);
}

/** Adresele IPv4 ale calculatorului în rețeaua locală. */
export function lanAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((item) => item && item.family === 'IPv4' && !item.internal)
    .map((item) => item.address);
}

/** Setările serverului: variabile de mediu, apoi `overrides` (folosit în teste). */
export function loadConfig(overrides = {}) {
  const hosts = ['localhost', '127.0.0.1', ...lanAddresses()];
  return {
    port: positive('PORT', 3000),
    // 0.0.0.0: serverul e vizibil în rețeaua locală, ca telefonul să poată deschide /device/.
    host: process.env.HOST ?? '0.0.0.0',
    webDir: path.join(root, 'web'),
    sharedDir: path.join(root, 'shared'),
    dataDir: process.env.DATA_DIR ?? path.join(root, 'data'),
    // Aplicatia helper pentru Mac, facuta cu `npm run app`. Serverul o da la descarcare daca exista.
    helperAppFile: path.join(root, 'node_modules', '.cache', 'esti-uman', 'app', 'EstiUman-Helper-mac.zip'),

    sessionTtlMs: positive('SESSION_TTL_MS', 30 * 60_000),
    sessionsPerMinute: positive('SESSIONS_PER_MINUTE', 300), // pe adresă IP
    maxSessions: 5000,
    maxPairTries: 10, // coduri de dispozitiv încercate într-o sesiune
    pairsPerMinute: 30, // coduri de dispozitiv incercate de pe o adresa IP

    // Site-urile care folosesc verificarea.
    siteSecret: process.env.SITE_SECRET ?? DEV_SITE_SECRET,
    tokenTtlMs: 2 * 60_000,
    returnOrigins: list('RETURN_ORIGINS') ?? hosts.map((host) => `http://${host}:${DEMO_SITE_PORT}`),

    // Cheia de inscriere a dispozitivelor. Goala: serverul isi face una in data/device-key.
    deviceKey: process.env.DEVICE_KEY ?? '',
    // Frana la ghicit, pe dispozitiv: atatea porniri de proba fara "human" sunt libere,
    // apoi fiecare asteapta de doua ori mai mult decat cea dinainte, pana la maxim.
    deviceFreeRuns: positive('DEVICE_FREE_RUNS', 5),
    deviceCooldownMs: 30_000,
    deviceCooldownMaxMs: 60 * 60_000,

    now: Date.now,
    log: console.error,
    ...overrides,
  };
}
