import { io } from '/socket.io/socket.io.esm.min.js';
import { VERSION, answerChallenge, publicKeyOf } from '/shared/device-channel.js';
import { digitPattern } from '/shared/haptic.js';
import { KEY_KEY, deviceKeys } from '/js/device-keys.js';
import { el, showError } from '/js/ui.js';

// Pagina de dispozitiv: primeste ce trimit probele.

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

const fromLink = new URLSearchParams(location.hash.slice(1));
if (location.hash) history.replaceState(null, '', location.pathname + location.search);
let pairToken = fromLink.get('pair');
let pairing = pairToken !== null;
let state = { paired: false, code: null };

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

const canVibrate = typeof navigator.vibrate === 'function';
const canStayAwake = 'wakeLock' in navigator;
const touch = matchMedia('(pointer: coarse)').matches;
nodes.unsupported.hidden = canVibrate || !touch;
nodes.desktop.hidden = touch;

const debug = new URLSearchParams(location.search).has('debug');
nodes.debug.hidden = !debug;

const keys = await deviceKeys();
let channel = null;
let hellos = 0;
let greeted = false;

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

let armed = false;
let current = null;
let finished = false;
let idleTimer = null;
let wakeLock = null;

function vibrate(pattern) {
  if (canVibrate) navigator.vibrate(pattern);
}

const pulses = (pattern) => pattern.filter((ms, index) => index % 2 === 0 && ms > 0).length;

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

function arm() {
  vibrate(120);
  armed = true;
  socket.emit('device:ready', {});
  keepAwake();
  renderHaptic();
}

function replay() {
  if (!current || current.replays >= 1) return;
  current.replays += 1;
  vibrate(current.pattern);
  renderHaptic();
}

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
    nodes.haptic.replaceChildren(el('p', { class: 'muted', text: 'Legat, dar fără vibrații: proba haptică nu poate rula aici.' }));
    return;
  }

  if (current) {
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

function setConnection(on, text) {
  nodes.connection.dataset.on = String(on);
  nodes.connection.textContent = text;
}

function showState() {
  nodes.paired.hidden = !state.paired;
  nodes.unpaired.hidden = state.paired || pairing;
  nodes.code.textContent = state.code ?? '';
}

async function pairFromLink() {
  const token = pairToken;
  pairToken = null;
  let reply = null;
  try {
    reply = await socket.timeout(5000).emitWithAck('device:pair', token);
  } catch {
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

socket.on('device:challenge', async (challenge, ack) => {
  hellos += 1;
  const mine = hellos;
  let answered;
  try {
    answered = await answerChallenge(keys, challenge, enrollKey());
  } catch {
    return;
  }
  if (mine !== hellos) return;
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
    return;
  }
  const { paired, code } = opened;
  if (!greeted) {
    greeted = true;
    localStorage.removeItem(KEY_KEY);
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
    return;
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
