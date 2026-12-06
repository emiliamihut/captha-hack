import { io } from '/socket.io/socket.io.esm.min.js';
import { VERSION, answerChallenge, publicKeyOf } from '/shared/device-channel.js';
import { createPairLink, releaseDevice } from './api.js';
import { KEY_KEY, deviceKeys } from './device-keys.js';

// Telefonul pe care e deschisa pagina isi e singur dispozitiv: pagina arata tastele si tot ea
// primeste, pe canalul de dispozitiv, tiparul pe care il vibreaza telefonul. Vorbeste protocolul
// paginii /device/ (web/device/device.js) si are aceeasi identitate, deci telefonul se inscrie o
// singura data, cu un link care aduce #key=…: /device/#key=… sau chiar pagina de verificare.
//
// Tiparul ajunge astfel in browserul care si raspunde: pe telefon nu exista azi alta cale catre
// motorul de vibratii. Pe laptop ramane helperul de trackpad, in afara browserului.

const touch = matchMedia('(pointer: coarse)').matches; // telefon sau tableta
/** Chrome pe Android: ecran tactil si navigator.vibrate. Pe iPhone niciun browser nu poate vibra. */
export const OWN_DEVICE = touch && typeof navigator.vibrate === 'function';

// Cheia de inscriere din link. O scoatem din adresa, ca sa nu ramana in istoric sau la o reincarcare.
if (OWN_DEVICE && location.hash.includes('key=')) {
  const fromLink = new URLSearchParams(location.hash.slice(1));
  const key = fromLink.get('key');
  if (key) localStorage.setItem(KEY_KEY, key);
  fromLink.delete('key');
  const rest = fromLink.toString();
  history.replaceState(null, '', location.pathname + location.search + (rest ? `#${rest}` : ''));
}

let socket = null;
let channel = null; // canalul criptat al conexiunii curente
let hellos = 0; // al catelea salut e cel mai nou: doar el schimba canalul
let accepted = null; // promisiunea conectarii: serverul a primit telefonul
let linking = null; // promisiunea legarii de sesiunea paginii
let linked = false;
let armed = false; // omul a atins pagina: are voie sa vibreze
let current = null; // cifra in curs: { pattern, replays }

function failure(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

/** Conecteaza telefonul ca dispozitiv. Se implineste cand serverul l-a primit. */
function connect() {
  accepted ??= (async () => {
    const keys = await deviceKeys();
    if (keys === null) throw failure('no_https');
    const publicKey = await publicKeyOf(keys);
    return new Promise((resolve, reject) => {
      let greeted = false; // dupa prima 'device:state' a conexiunii: serverul ne-a primit
      const giveUp = (code) => {
        accepted = null; // o noua incercare porneste de la capat
        linking = null;
        linked = false;
        socket.disconnect();
        reject(failure(code));
      };
      socket = io({ forceNew: true, auth: { role: 'device', v: VERSION, publicKey, name: 'Telefon', haptics: true } });
      socket.on('connect', () => {
        greeted = false;
      });
      // Serverul cere dovada ca avem cheia privata; la prima vizita, si cheia de inscriere.
      socket.on('device:challenge', async (challenge, ack) => {
        hellos += 1;
        const mine = hellos;
        let answered;
        try {
          answered = await answerChallenge(keys, challenge, localStorage.getItem(KEY_KEY));
        } catch {
          return; // salut care nu se poate citi: serverul renunta singur
        }
        if (mine !== hellos) return; // un salut mai nou a venit intre timp
        channel = answered;
        ack(channel.reply);
      });
      socket.on('device:refused', ({ error }) => {
        if (error === 'bad_enroll_key') localStorage.removeItem(KEY_KEY);
        giveUp(error);
      });
      socket.on('connect_error', () => {
        if (!linked) giveUp('unreachable');
      });
      socket.on('device:state', async (frame) => {
        try {
          await channel.open('device:state', frame);
        } catch {
          return; // cadru strain, stricat sau reluat
        }
        if (greeted) return;
        greeted = true;
        localStorage.removeItem(KEY_KEY); // serverul ne-a primit: cheia de inscriere nu mai e de folos
        if (armed) socket.emit('device:ready', {}); // dupa o reconectare serverul a uitat ca eram pregatiti
        resolve();
      });
      socket.on('probe', async (frame) => {
        let message;
        try {
          message = await channel.open('probe', frame);
        } catch {
          return;
        }
        if (message.probe !== 'haptic') return;
        if (message.type === 'play') {
          current = { pattern: message.payload.pattern, replays: 0 };
          if (armed && !document.hidden) navigator.vibrate(current.pattern);
        } else if (message.type === 'end') {
          navigator.vibrate(0);
          current = null;
        }
      });
    });
  })();
  accepted.catch(() => {
    accepted = null;
  });
  return accepted;
}

/**
 * Leaga telefonul de sesiunea paginii, fara cod si fara QR. Arunca o eroare cu `code`:
 * no_https, not_enrolled, bad_enroll_key, too_many_devices, unreachable sau raspunsul serverului.
 */
export function linkOwnDevice() {
  linking ??= (async () => {
    await connect();
    for (let tries = 0; ; tries += 1) {
      const { token } = await createPairLink();
      const reply = await socket.timeout(5000).emitWithAck('device:pair', token).catch(() => null);
      if (reply?.ok) break;
      // sesiunea are alt dispozitiv, ramas de la alta proba: telefonul ii ia locul, o singura data
      if (reply?.error === 'device_already_bound' && tries === 0) {
        await releaseDevice();
        continue;
      }
      throw failure(reply?.error ?? 'server_timeout');
    }
    linked = true;
  })();
  linking.catch(() => {
    linking = null;
  });
  return linking;
}

/** Telefonul e legat de sesiunea acestei pagini. */
export const ownDeviceLinked = () => linked;

/**
 * Chemat dintr-o atingere: de aici browserul lasa pagina sa vibreze. Se implineste dupa ce
 * serverul stie ca telefonul e pregatit, deci proba poate porni imediat dupa.
 */
export async function armOwnDevice() {
  armed = true;
  await socket?.timeout(3000).emitWithAck('device:ready', {}).catch(() => null);
}

/** Vibreaza inca o data cifra in curs. O singura reluare pe cifra; intoarce false daca s-a dus. */
export function replayOwnDevice() {
  if (!current || current.replays >= 1) return false;
  current.replays += 1;
  navigator.vibrate(current.pattern);
  return true;
}
