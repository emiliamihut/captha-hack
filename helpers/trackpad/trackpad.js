import { execFileSync, spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';
import { ENROLL_LABEL, SEALED_EVENTS, VERSION } from '../../shared/device-channel.js';

// Helperul de trackpad: un dispozitiv ca telefonul, dar vibratiile ies prin trackpadul MacBook-ului.
//   npm run trackpad                               serverul local (http://127.0.0.1:3000)
//   npm run trackpad -- --open                     deschide singur pagina probei, cu trackpadul legat
//   npm run trackpad -- http://192.168.1.20:3000   alt server
// Afiseaza un link catre pagina probei: codul din # leaga trackpadul fara tastat.
// Playerul (player.swift) se compileaza singur la prima pornire si dupa fiecare schimbare.
//
// Helperul e doar curierul: cheia dispozitivului sta in player, iar cifrele trec pe aici criptate.
// Prima conectare inscrie trackpadul la server, cu cheia de inscriere: din DEVICE_KEY sau,
// cand serverul ruleaza din acelasi folder, din data/device-key.
// Pentru teste: TRACKPAD_DRYRUN=1 (player care nu atinge trackpadul), TRACKPAD_STATE (folderul cheii).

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
const serverUrl = args.find((arg) => !arg.startsWith('--')) ?? process.env.VERIFY_URL ?? 'http://127.0.0.1:3000';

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
  not_enrolled: 'Serverul nu cunoaște încă trackpadul acesta. Pornește helperul cu DEVICE_KEY=<cheia de înscriere din terminalul serverului> npm run trackpad',
  bad_enroll_key: 'Cheia de înscriere e greșită. Ia-o din terminalul serverului: DEVICE_KEY=… npm run trackpad',
  too_many_devices: 'Serverul are prea multe dispozitive înscrise. Șterge din data/devices.json pe cele nefolosite.',
};

/** Pagina probei, cu codul de legare in #: cine o deschide leaga trackpadul fara sa tasteze. */
function pageLink(code) {
  const url = new URL('/haptic/', serverUrl);
  if (url.hostname === '127.0.0.1') url.hostname = 'localhost'; // adresa pe care o arata si serverul
  url.hash = `code=${code}`;
  return url.href;
}

buildPlayer();
mkdirSync(state, { recursive: true });
const player = spawn(binary, [keyFile], { stdio: ['pipe', 'pipe', 'inherit'] });
let socket = null; // se face dupa ce playerul isi spune cheia publica
let opened = false; // cu --open, pagina se deschide o singura data pe pornire
let lastError = null; // aceeasi eroare nu se repeta la fiecare reincercare
let refused = false; // serverul a spus de ce inchide
let greeted = false; // 'device:ready' pleaca o data pe conexiune, dupa prima stare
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
function showState({ paired, code }) {
  // prima stare pe o conexiune = serverul ne-a primit; la fiecare reconectare uita ca eram pregatiti
  if (!greeted) {
    greeted = true;
    socket.emit('device:ready', {});
  }
  if (paired) {
    console.log('Legat de o sesiune. În timpul probei ține un deget pe trackpad.');
    return;
  }
  if (!code) return;
  const link = pageLink(code);
  console.log(`Deschide pagina probei (trackpadul se leagă singur):\n  ${link}`);
  console.log(`Sau tastează codul ${code} în pagina de verificare, la „Dispozitiv”.`);
  if (openPage && !opened) {
    opened = true;
    spawn('open', [link], { stdio: 'ignore' }).on('error', () => {});
  }
}

function connect({ publicKey, store }) {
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
