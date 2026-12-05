import { io } from '/socket.io/socket.io.esm.min.js';
import { VERSION, answerChallenge, generateDeviceKey, publicKeyOf } from '/shared/device-channel.js';
import { digitPattern } from '/shared/haptic.js';
import { el, showError } from '/js/ui.js';

// Pagina de dispozitiv: telefonul (sau orice alt browser) care primește ce trimit probele
// cu ctx.sendToDevice. Se conectează singură și se leagă din linkul QR sau cu codul afișat.
//
// Un helper nativ vorbește același protocol (pasii criptarii: shared/device-channel.js):
//   conectare   io(server, { auth: { role: 'device', v: 2, publicKey, name, haptics } })
//   primește    'device:challenge' { nonce, key, enrolled }, cu confirmare { proof, enroll? }
//               'device:refused'   { error }: serverul nu primeste dispozitivul
//               'device:state'     { n, data } → { paired, code, name }: de aici incolo e primit
//               'probe'            { n, data } → { probe, type, payload }
//               amandoua vin criptate pentru cheia dispozitivului: channel.open(eveniment, cadru)
//   trimite     'device:release'
//               'device:ready'   poate reda probele (aici: dupa ce omul atinge ecranul)
//               'device:pair'    tokenul din QR (/device/#pair=…), cu confirmare { ok, error }
//   haptics: false = nu poate vibra deloc (iPhone); lipsa inseamna ca poate

const KEY_KEY = 'esti-uman.device-key'; // cheia de inscriere, pana cand serverul ne primeste
const KEY_DB = 'esti-uman';

const nodes = {
  connection: document.querySelector('#connection'),
  unsupported: document.querySelector('#unsupported'),
  desktop: document.querySelector('#desktop'),
  unpaired: document.querySelector('#unpaired'),
  paired: document.querySelector('#paired'),
  code: document.querySelector('#code'),
  haptic: document.querySelector('#haptic'),
  debug: document.querySelector('#debug'),
  log: document.querySelector('#log'),
};

/** O cerere IndexedDB ca promisiune. */
const settled = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/**
 * Cheile dispozitivului. Cea privata sta in IndexedDB si nu poate fi scoasa din browser.
 * null = browserul nu are WebCrypto aici (http in afara localhost).
 */
async function deviceKeys() {
  if (!globalThis.crypto?.subtle) return null;
  try {
    const opening = indexedDB.open(KEY_DB, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('keys');
    const db = await settled(opening);
    const saved = await settled(db.transaction('keys').objectStore('keys').get('device'));
    if (saved) return saved;
    const made = await generateDeviceKey();
    await settled(db.transaction('keys', 'readwrite').objectStore('keys').put(made, 'device'));
    return made;
  } catch {
    return generateDeviceKey(); // fara IndexedDB (navigare privata): chei doar pentru vizita asta
  }
}

// Linkul poate aduce #key=… (cheia serverului) si #pair=… (legarea din QR). Le scoatem din
// adresa, ca o reincarcare sa nu refoloseasca tokenul.
const fromLink = new URLSearchParams(location.hash.slice(1));
if (location.hash) history.replaceState(null, '', location.pathname + location.search);
let pairToken = fromLink.get('pair'); // se trimite o singura data, la prima conectare
let pairing = pairToken !== null; // pana raspunde serverul nu aratam codul
let state = { paired: false, code: null }; // ultima 'device:state'

/** Cheia de inscriere a serverului. Vine o singura data, in linkul /device/#key=… */
function enrollKey() {
  const key = fromLink.get('key');
  if (key) localStorage.setItem(KEY_KEY, key);
  return localStorage.getItem(KEY_KEY);
}

const REFUSALS = {
  not_enrolled:
    'Dispozitivul acesta nu e înscris la server. Deschide o dată linkul de înscriere din terminalul serverului (cel cu #key=…), apoi scanează din nou codul QR.',
  bad_enroll_key: 'Cheia de înscriere din link e greșită. Ia linkul din terminalul serverului.',
  too_many_devices: 'Serverul are prea multe dispozitive înscrise.',
};

// Chrome pe Android are navigator.vibrate; pe iPhone niciun browser nu il are.
const canVibrate = typeof navigator.vibrate === 'function';
const canStayAwake = 'wakeLock' in navigator; // doar pe https sau localhost
const touch = matchMedia('(pointer: coarse)').matches; // telefon sau tableta
nodes.unsupported.hidden = canVibrate || !touch;
nodes.desktop.hidden = touch; // pe calculator vibreaza doar helperul de trackpad

// Cu ?debug în adresă, pagina listează mesajele primite. Doar pentru dezvoltare:
// la proba haptică asta înseamnă codul pe ecran.
const debug = new URLSearchParams(location.search).has('debug');
nodes.debug.hidden = !debug;

const keys = await deviceKeys();
let channel = null; // canalul criptat al conexiunii curente
let hellos = 0; // al catelea salut e cel mai nou: doar el schimba canalul
let greeted = false; // dupa prima 'device:state' a conexiunii: serverul ne-a primit

const socket = io({
  autoConnect: keys !== null,
  auth: {
    role: 'device',
    v: VERSION,
    publicKey: keys ? await publicKeyOf(keys) : '',
    name: touch ? 'Telefon' : 'Calculator',
    haptics: canVibrate,
  },
});

// ── Vibratii ────────────────────────────────────────────────────────────────
// Browserul vibreaza doar dupa ce omul a atins pagina macar o data.

let armed = false; // omul a atins ecranul: pagina are voie sa vibreze
let current = null; // cifra in curs: { step, of, pattern, replays }
let finished = false; // proba tocmai s-a terminat
let idleTimer = null;
let wakeLock = null;

function vibrate(pattern) {
  if (canVibrate) navigator.vibrate(pattern);
}

/** Pulsurile dintr-un tipar, adica cifra. Doar pentru ?debug. */
const pulses = (pattern) => pattern.filter((ms, index) => index % 2 === 0 && ms > 0).length;

/** Ecranul ramane aprins: daca se stinge, pagina e ascunsa si vibratia se opreste. */
async function keepAwake() {
  if (!canStayAwake || wakeLock || document.hidden) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => {
      wakeLock = null;
    });
  } catch {
    wakeLock = null;
  }
}

/** Prima atingere: o vibratie scurta de proba, apoi serverul afla ca dispozitivul e pregatit. */
function arm() {
  vibrate(120);
  armed = true;
  socket.emit('device:ready', {});
  keepAwake();
  renderHaptic();
}

/** O singura reluare pe cifra. */
function replay() {
  if (!current || current.replays >= 1) return;
  current.replays += 1;
  vibrate(current.pattern);
  renderHaptic();
}

/** Inapoi la asteptare dupa `ms`, daca serverul nu mai trimite nimic. */
function idleAfter(ms) {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    current = null;
    finished = false;
    renderHaptic();
  }, ms);
}

function button(text, onclick, { primary = false, disabled = false } = {}) {
  return el('button', { class: primary ? 'btn primary' : 'btn', type: 'button', text, onclick, disabled });
}

function renderHaptic() {
  if (!canVibrate) {
    // explicatia e in anuntul de sus
    nodes.haptic.replaceChildren(el('p', { class: 'muted', text: 'Legat, dar fără vibrații: proba haptică nu poate rula aici.' }));
    return;
  }

  if (current) {
    // Doar pasul, fara nimic care sa mearga in ritmul vibratiilor.
    nodes.haptic.replaceChildren(
      el('p', { class: 'prompt', text: `Cifra ${current.step} din ${current.of}` }),
      el('p', { text: armed ? 'Numără vibrațiile, apoi apasă cifra pe calculator.' : 'Atinge butonul ca să simți cifra.' }),
      armed
        ? button('Simte din nou', replay, { disabled: current.replays >= 1 })
        : button(
            'Simte cifra',
            () => {
              arm();
              vibrate(current.pattern);
            },
            { primary: true },
          ),
    );
    return;
  }

  if (!armed) {
    nodes.haptic.replaceChildren(
      el('p', { text: 'Atinge butonul ca telefonul să poată vibra. Ar trebui să simți o vibrație scurtă.' }),
      button('Pregătește vibrațiile', arm, { primary: true }),
    );
    return;
  }

  const parts = [
    el('p', {
      text: finished
        ? 'Gata. Verdictul apare pe calculator.'
        : 'Pregătit. Ține telefonul în mână: cifrele vin aici când pornești proba pe calculator.',
    }),
    button('Simte un exemplu: cifra 2', () => vibrate(digitPattern(2))),
  ];
  if (!canStayAwake) {
    parts.push(
      el('p', {
        class: 'muted small',
        text: 'Ecranul se poate stinge în timpul probei, iar atunci vibrația se oprește. Mărește timpul de stingere a ecranului sau deschide pagina prin https.',
      }),
    );
  }
  nodes.haptic.replaceChildren(...parts);
}

// Ce face dispozitivul cu fiecare mesaj: handlers[probă][tip](payload).
const handlers = {
  haptic: {
    play({ step, of, pattern, windowMs }) {
      current = { step, of, pattern, replays: 0 };
      finished = false;
      if (armed && !document.hidden) vibrate(pattern);
      idleAfter(windowMs + 2000);
      renderHaptic();
    },
    end() {
      vibrate(0);
      current = null;
      finished = true;
      idleAfter(4000);
      renderHaptic();
    },
  },
};

// ── Conexiunea ─────────────────────────────────────────────────────────────

function setConnection(on, text) {
  nodes.connection.dataset.on = String(on);
  nodes.connection.textContent = text;
}

function showState() {
  nodes.paired.hidden = !state.paired;
  nodes.unpaired.hidden = state.paired || pairing;
  nodes.code.textContent = state.code ?? '';
}

/** Legarea din QR. Daca tokenul nu mai merge, ramane legarea cu cod. */
async function pairFromLink() {
  const token = pairToken;
  pairToken = null;
  let reply = null;
  try {
    reply = await socket.timeout(5000).emitWithAck('device:pair', token);
  } catch {
    // fara raspuns de la server
  }
  pairing = false;
  if (!reply?.ok) {
    showError(new Error('Linkul din QR a expirat sau a fost folosit deja. Scanează din nou codul de pe calculator sau tastează acolo codul de mai jos.'));
  }
  showState();
}

socket.on('connect', () => {
  showError(null);
  greeted = false;
  setConnection(true, 'conectat');
});

// Serverul cere dovada ca avem cheia privata; la prima vizita, si cheia de inscriere.
socket.on('device:challenge', async (challenge, ack) => {
  hellos += 1;
  const mine = hellos;
  let answered;
  try {
    answered = await answerChallenge(keys, challenge, enrollKey());
  } catch {
    return; // salut care nu se poate citi: serverul renunta singur dupa cateva secunde
  }
  if (mine !== hellos) return; // un salut mai nou a venit intre timp
  channel = answered;
  ack(channel.reply);
});

socket.on('device:refused', ({ error }) => {
  if (error === 'bad_enroll_key') localStorage.removeItem(KEY_KEY);
  nodes.unpaired.hidden = true;
  nodes.paired.hidden = true;
  showError(new Error(REFUSALS[error] ?? `Serverul a refuzat dispozitivul (${error}).`));
});

socket.on('disconnect', () => setConnection(false, 'deconectat'));

socket.on('connect_error', () => {
  setConnection(false, 'neconectat');
  nodes.unpaired.hidden = true;
  nodes.paired.hidden = true;
  showError(new Error('Nu mă pot conecta la server.'));
});

socket.on('device:state', async (frame) => {
  let opened;
  try {
    opened = await channel.open('device:state', frame);
  } catch {
    return; // cadru strain, stricat sau reluat
  }
  const { paired, code } = opened;
  if (!greeted) {
    // serverul ne-a primit: cheia de inscriere nu mai e de folos
    greeted = true;
    localStorage.removeItem(KEY_KEY);
    // dupa o reconectare serverul a uitat ca eram pregatiti
    if (armed) socket.emit('device:ready', {});
    if (pairToken !== null) pairFromLink();
  }
  state = { paired, code };
  showState();
  if (!paired) {
    current = null;
    finished = false;
  }
  renderHaptic();
});

socket.on('probe', async (frame) => {
  let message;
  try {
    message = await channel.open('probe', frame);
  } catch {
    return; // cadru strain, stricat sau reluat
  }
  const { probe, type, payload } = message;
  handlers[probe]?.[type]?.(payload);
  if (debug) {
    const decoded = Array.isArray(payload?.pattern) ? `  → ${pulses(payload.pattern)} vibrații` : '';
    nodes.log.prepend(
      el('li', { text: `${new Date().toLocaleTimeString('ro-RO')}  ${probe}/${type}  ${JSON.stringify(payload)}${decoded}` }),
    );
  }
});

document.querySelector('#release').addEventListener('click', () => socket.emit('device:release'));

// Ecranul aprins se pierde cand pagina e ascunsa; il cerem din nou la revenire.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && armed) keepAwake();
});

renderHaptic();

if (keys === null) {
  setConnection(false, 'neconectat');
  showError(
    new Error(
      'Pagina de dispozitiv merge doar prin https (sau pe localhost): altfel browserul nu poate ține cheia dispozitivului. Deschide serviciul printr-un tunel https, de exemplu cloudflared.',
    ),
  );
}
