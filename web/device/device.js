import { io } from '/socket.io/socket.io.esm.min.js';
import { el, showError } from '/js/ui.js';

// Pagina de dispozitiv: telefonul (sau orice alt browser) care primește ce trimit probele
// cu ctx.sendToDevice. Se conectează singură, își arată codul și așteaptă să fie legată.
//
// Un helper nativ vorbește același protocol:
//   conectare   io(server, { auth: { role: 'device', token, name, key } })
//   primește    'device:state' { paired, code, name }
//               'probe'        { probe, type, payload }
//   trimite     'device:release'

const TOKEN_KEY = 'esti-uman.device-token';
const KEY_KEY = 'esti-uman.device-key';

const nodes = {
  connection: document.querySelector('#connection'),
  unpaired: document.querySelector('#unpaired'),
  paired: document.querySelector('#paired'),
  code: document.querySelector('#code'),
  debug: document.querySelector('#debug'),
  log: document.querySelector('#log'),
};

// Ce face dispozitivul cu fiecare mesaj: handlers[probă][tip](payload).
const handlers = {
  haptic: {
    // TODO: redarea vibrațiilor. Nimic din payload nu are voie să apară pe ecran.
    play() {},
  },
};

/** Secretul dispozitivului. Rămâne în browser, ca la reconectare să fie recunoscut. */
function deviceToken() {
  let token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    // getRandomValues merge și pe http:// în rețeaua locală; randomUUID nu.
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(TOKEN_KEY, token);
  }
  return token;
}

/** Cheia cerută de server când DEVICE_KEY e setat. Se dă o singură dată: /device/#key=… */
function deviceKey() {
  const fromLink = new URLSearchParams(location.hash.slice(1)).get('key');
  if (fromLink) {
    localStorage.setItem(KEY_KEY, fromLink);
    history.replaceState(null, '', location.pathname + location.search);
  }
  return localStorage.getItem(KEY_KEY) ?? undefined;
}

// Cu ?debug în adresă, pagina listează mesajele primite. Doar pentru dezvoltare:
// la proba haptică asta înseamnă codul pe ecran.
const debug = new URLSearchParams(location.search).has('debug');
nodes.debug.hidden = !debug;

function setConnection(on, text) {
  nodes.connection.dataset.on = String(on);
  nodes.connection.textContent = text;
}

const socket = io({
  auth: {
    role: 'device',
    token: deviceToken(),
    key: deviceKey(),
    name: matchMedia('(pointer: coarse)').matches ? 'Telefon' : 'Calculator',
  },
});

socket.on('connect', () => {
  showError(null);
  setConnection(true, 'conectat');
});

socket.on('disconnect', () => setConnection(false, 'deconectat'));

socket.on('connect_error', (error) => {
  setConnection(false, 'neconectat');
  nodes.unpaired.hidden = true;
  nodes.paired.hidden = true;
  showError(
    error.message === 'device_key_required'
      ? new Error('Serverul primește doar dispozitive cu cheie. Deschide linkul cu #key=… primit de la echipă.')
      : new Error('Nu mă pot conecta la server.'),
  );
});

socket.on('device:state', ({ paired, code }) => {
  nodes.paired.hidden = !paired;
  nodes.unpaired.hidden = paired;
  nodes.code.textContent = code ?? '';
});

socket.on('probe', ({ probe, type, payload }) => {
  handlers[probe]?.[type]?.(payload);
  if (debug) {
    nodes.log.prepend(el('li', { text: `${new Date().toLocaleTimeString('ro-RO')}  ${probe}/${type}  ${JSON.stringify(payload)}` }));
  }
});

document.querySelector('#release').addEventListener('click', () => socket.emit('device:release'));
