import { execFileSync, spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';
import { ENROLL_LABEL, SEALED_EVENTS, VERSION } from '../../shared/device-channel.js';
import { HELPER_APP, HELPER_PORT } from '../../shared/local-helper.js';

// Helperul de trackpad: un dispozitiv ca telefonul, dar vibratiile ies prin trackpadul MacBook-ului.
//   npm run trackpad                               serverul local (http://127.0.0.1:3000)
//   npm run trackpad -- --open                     deschide singur pagina probei, cu trackpadul legat
//   npm run trackpad -- http://192.168.1.20:3000   alt server
// Afiseaza un link catre pagina probei: codul din # leaga trackpadul fara tastat.
// Pagina de verificare deschisa pe acelasi Mac il poate lega si singura ("Pe acest laptop"):
// vezi shared/local-helper.js.
// Playerul (player.swift) se compileaza singur la prima pornire si dupa fiecare schimbare.
//
// Helperul e doar curierul: cheia dispozitivului sta in player, iar cifrele trec pe aici criptate.
// Prima conectare inscrie trackpadul la server, cu cheia de inscriere: din DEVICE_KEY sau,
// cand serverul ruleaza din acelasi folder, din data/device-key.
// Pentru teste: TRACKPAD_DRYRUN=1 (player care nu atinge trackpadul), TRACKPAD_STATE (folderul cheii),
// TRACKPAD_PORT (alt port pentru legarea din pagina; 0 = oricare liber).

const root = fileURLToPath(new URL('../..', import.meta.url));
const source = fileURLToPath(new URL('player.swift', import.meta.url));
const cache = path.join(root, 'node_modules', '.cache', 'esti-uman');
const dryRun = process.env.TRACKPAD_DRYRUN === '1';
const binary = path.join(cache, dryRun ? 'trackpad-player-dryrun' : 'trackpad-player');
const state = process.env.TRACKPAD_STATE ?? cache;
const keyFile = path.join(state, 'trackpad-key.json');
const args = process.argv.slice(2);
const openPage = args.includes('--open');
// 127.0.0.1, nu localhost: localhost poate ajunge pe IPv6, iar serverul asculta pe IPv4
const DEFAULT_URL = 'http://127.0.0.1:3000';
const serverUrl = args.find((arg) => !arg.startsWith('--')) ?? process.env.VERIFY_URL ?? DEFAULT_URL;
// comanda cu care se porneste din nou helperul catre acelasi server
const rerun = serverUrl === DEFAULT_URL ? 'npm run trackpad' : `npm run trackpad -- ${serverUrl}`;
const localPort = Number(process.env.TRACKPAD_PORT ?? HELPER_PORT);
const LOOPBACK = ['127.0.0.1', 'localhost'];

function buildPlayer() {
  if (existsSync(binary) && statSync(binary).mtimeMs >= statSync(source).mtimeMs) return;
  mkdirSync(cache, { recursive: true });
  console.log('Compilez playerul de trackpad…');
  execFileSync('swiftc', ['-O', ...(dryRun ? ['-D', 'DRYRUN'] : []), source, '-o', binary], { stdio: 'inherit' });
}

/** Cheia de inscriere a serverului, daca o putem afla. */
function enrollKey() {
  if (process.env.DEVICE_KEY) return process.env.DEVICE_KEY;
  const file = path.join(process.env.DATA_DIR ?? path.join(root, 'data'), 'device-key');
  return existsSync(file) ? readFileSync(file, 'utf8').trim() : null;
}

/** Dovada ca stim cheia de inscriere, legata de acest salut si de cheia trackpadului. */
function enrollProof(key, challenge, publicKey) {
  const bytes = (text) => Buffer.from(text, 'base64url');
  return createHmac('sha256', key)
    .update(Buffer.concat([Buffer.from(ENROLL_LABEL), bytes(challenge.nonce), bytes(challenge.key), bytes(publicKey)]))
    .digest('base64url');
}

const REFUSALS = {
  not_enrolled: `Serverul nu cunoaște încă trackpadul acesta. Pornește helperul cu DEVICE_KEY=<cheia de înscriere din terminalul serverului> ${rerun}`,
  bad_enroll_key: `Cheia de înscriere e greșită. Ia-o din terminalul serverului: DEVICE_KEY=… ${rerun}`,
  too_many_devices: 'Serverul are prea multe dispozitive înscrise. Șterge din data/devices.json pe cele nefolosite.',
};

/** O pagina a serverului, cu numele pe care il arata si el (localhost, nu 127.0.0.1). */
function pageUrl(route) {
  const url = new URL(route, serverUrl);
  if (url.hostname === '127.0.0.1') url.hostname = 'localhost';
  return url;
}

/** Pagina probei, cu codul de legare in #: cine o deschide leaga trackpadul fara sa tasteze. */
function pageLink(code) {
  const url = pageUrl('/haptic/');
  url.hash = `code=${code}`;
  return url.href;
}

/** Paginile care au voie sa ceara legarea: doar ale serverului la care e conectat helperul. */
function pageOrigins() {
  const url = new URL(serverUrl);
  const origins = new Set([url.origin]);
  // serverul local are doua nume, iar pagina poate fi deschisa cu oricare
  if (LOOPBACK.includes(url.hostname)) {
    for (const host of LOOPBACK) origins.add(`${url.protocol}//${host}${url.port ? `:${url.port}` : ''}`);
  }
  return origins;
}

buildPlayer();
mkdirSync(state, { recursive: true });
const player = spawn(binary, [keyFile], { stdio: ['pipe', 'pipe', 'inherit'] });
let socket = null; // se face dupa ce playerul isi spune cheia publica
let opened = false; // cu --open, pagina se deschide o singura data pe pornire
let lastError = null; // aceeasi eroare nu se repeta la fiecare reincercare
let refused = false; // serverul a spus de ce inchide
let greeted = false; // 'device:ready' pleaca o data pe conexiune, dupa prima stare
let paired = false; // ultima stare primita de la server
let local = null; // serverul pentru legarea din pagina, cand asculta
const proofWaiters = []; // saluturile trimise playerului, in ordine: el raspunde tot in ordine
let hellos = 0; // al catelea salut e cel mai nou: doar lui i se raspunde serverului

const tellPlayer = (command) => player.stdin.write(`${JSON.stringify(command)}\n`);

function shutdown(code = 0) {
  socket?.close();
  player.stdin.end();
  process.exit(code);
}

// Playerul raspunde cu cate o linie JSON. Niciuna nu contine cifra.
createInterface({ input: player.stdout }).on('line', (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  if (message.ready) {
    connect(message);
  } else if (message.proof !== undefined || message.error !== undefined) {
    proofWaiters.shift()?.(message.proof ?? null);
  } else if (message.state) {
    showState(message.state);
  } else if (message.event === 'play') {
    console.log(`Cifra ${message.step} din ${message.of}: simte…`);
  } else if (message.event === 'end') {
    console.log('Proba s-a încheiat. Verdictul e în pagină.');
  }
});

player.on('exit', (code, signal) => {
  if (signal !== 'SIGINT') console.error(`Playerul de trackpad s-a oprit (cod ${code ?? signal}).`);
  process.exit(signal === 'SIGINT' ? 0 : 1);
});

/** Starea trimisa de server, deschisa de player: legat sau codul de legare. */
function showState(update) {
  // prima stare pe o conexiune = serverul ne-a primit; la fiecare reconectare uita ca eram pregatiti
  if (!greeted) {
    greeted = true;
    socket.emit('device:ready', {});
  }
  paired = Boolean(update.paired);
  if (paired) {
    console.log('Legat de o sesiune. În timpul probei ține un deget pe trackpad.');
    return;
  }
  const { code } = update;
  if (!code) return;
  const link = pageLink(code);
  if (local) console.log(`Deschide pagina de verificare și alege „Pe acest laptop”:\n  ${pageUrl('/').href}`);
  console.log(`${local ? 'Sau direct' : 'Deschide'} pagina probei (trackpadul se leagă singur):\n  ${link}`);
  console.log(`Sau tastează codul ${code} în pagina de verificare, la „Dispozitiv”.`);
  if (openPage && !opened) {
    opened = true;
    spawn('open', [link], { stdio: 'ignore' }).on('error', () => {});
  }
}

/**
 * Legarea din pagina, fara cod (shared/local-helper.js). Raspunde doar paginilor serverului
 * nostru si doar cererilor trimise chiar acestui Mac; tot ce poate cere o pagina e legarea
 * cu un token de o singura folosire, pe care serverul il verifica.
 */
function listenLocal() {
  const origins = pageOrigins();
  const server = createServer((request, response) => {
    const { origin, host } = request.headers;
    const { port } = server.address();
    if (!origins.has(origin) || !LOOPBACK.some((name) => host === `${name}:${port}`)) {
      response.writeHead(403).end();
      return;
    }
    const send = (status, body, extra = {}) => {
      response.writeHead(status, {
        'Access-Control-Allow-Origin': origin,
        Vary: 'Origin',
        'Cache-Control': 'no-store',
        'Content-Type': 'application/json',
        ...extra,
      });
      response.end(body === undefined ? undefined : JSON.stringify(body));
    };

    if (request.method === 'OPTIONS') {
      send(204, undefined, {
        'Access-Control-Allow-Methods': 'GET, POST',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Private-Network': 'true',
        'Access-Control-Max-Age': '600',
      });
    } else if (request.method === 'GET' && request.url === '/') {
      send(200, { app: HELPER_APP, connected: Boolean(socket?.connected && greeted), paired });
    } else if (request.method === 'POST' && request.url === '/pair') {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', (chunk) => {
        body += chunk;
        if (body.length > 1024) request.destroy();
      });
      request.on('end', () => {
        let token;
        try {
          token = JSON.parse(body).token;
        } catch {
          token = undefined;
        }
        if (typeof token !== 'string') {
          send(400, { ok: false, error: 'bad_request' });
        } else if (!socket?.connected || !greeted) {
          send(503, { ok: false, error: 'helper_offline' });
        } else {
          // serverul decide: tokenul trebuie sa fie al unei sesiuni vii si nefolosit
          socket.timeout(5000).emit('device:pair', token, (error, reply) => {
            if (error) send(504, { ok: false, error: 'server_timeout' });
            else if (reply?.ok) send(200, { ok: true });
            else send(409, { ok: false, error: reply?.error ?? 'refused' });
          });
        }
      });
    } else {
      send(404, { ok: false, error: 'not_found' });
    }
  });

  server.on('listening', () => {
    local = server;
  });
  server.on('error', (error) => {
    console.error(
      error.code === 'EADDRINUSE'
        ? `Portul ${localPort} e ocupat (alt helper pornit?). „Pe acest laptop” din pagină nu merge; folosește linkul sau codul.`
        : `Legarea din pagină nu merge (${error.message}). Folosește linkul sau codul.`,
    );
  });
  server.listen(localPort, '127.0.0.1');
}

function connect({ publicKey, store }) {
  listenLocal();
  console.log(
    store === 'enclave'
      ? 'Cheia trackpadului stă în Secure Enclave: nu poate fi copiată de pe acest Mac.'
      : 'Cheia trackpadului stă într-un fișier (fără Secure Enclave pe acest Mac).',
  );
  socket = io(serverUrl, { auth: { role: 'device', v: VERSION, publicKey, name: 'Trackpad MacBook' } });

  socket.on('connect', () => {
    lastError = null;
    greeted = false;
    console.log(`Conectat la ${serverUrl}`);
  });

  // Serverul cere dovada ca avem cheia privata. O face playerul; helperul adauga doar inscrierea.
  socket.on('device:challenge', async (challenge, ack) => {
    hellos += 1;
    const mine = hellos;
    const proof = await new Promise((resolve) => {
      proofWaiters.push(resolve);
      tellPlayer({ op: 'hello', nonce: challenge?.nonce, key: challenge?.key });
    });
    // un salut mai nou a venit intre timp (reconectare in timpul unei cifre): playerul tine
    // cheile ultimului salut, deci doar acela primeste raspuns
    if (mine !== hellos || proof === null || typeof ack !== 'function') return;
    const reply = { proof };
    const key = challenge.enrolled ? null : enrollKey();
    if (key) reply.enroll = enrollProof(key, challenge, publicKey);
    ack(reply);
  });

  socket.on('device:refused', ({ error }) => {
    refused = true;
    console.error(REFUSALS[error] ?? `Serverul a refuzat trackpadul (${error}).`);
  });

  socket.on('disconnect', (reason) => {
    if (reason === 'io server disconnect') {
      // fara refuz: serverul tine o singura conexiune pe cheie, deci a pornit alt helper
      if (!refused) console.log('Alt helper de trackpad s-a conectat în locul acestuia. Mă opresc.');
      shutdown(refused ? 1 : 0);
    }
    console.log('Deconectat. Reîncerc…');
  });

  socket.on('connect_error', (error) => {
    if (error.message !== lastError) {
      lastError = error.message;
      console.error(
        error.message === 'bad_device_key'
          ? `Serverul de la ${serverUrl} nu a primit cheia trackpadului. E o versiune mai veche a serverului?`
          : `Nu mă pot conecta la ${serverUrl} (${error.message}). E pornit serverul (npm run dev)? Reîncerc…`,
      );
    }
    if (!socket.active) shutdown(1); // refuzat de server: nu mai reincearca singur
  });

  // Cadrele merg nedeschise la player: doar el are cheia. Din stare el da inapoi codul de
  // legare (vezi showState); din mesajele probei, doar pasul.
  for (const event of SEALED_EVENTS) {
    socket.on(event, (frame) => tellPlayer({ op: 'frame', event, n: frame?.n, data: frame?.data }));
  }
}

process.on('SIGINT', () => shutdown());
process.on('SIGTERM', () => shutdown());
