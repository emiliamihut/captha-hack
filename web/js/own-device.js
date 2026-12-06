import { io } from '/socket.io/socket.io.esm.min.js';
import { VERSION, answerChallenge, publicKeyOf } from '/shared/device-channel.js';
import { createPairLink, releaseDevice } from './api.js';
import { KEY_KEY, deviceKeys } from './device-keys.js';

// Telefonul Android isi e singur dispozitiv: vibreaza chiar el.

const touch = matchMedia('(pointer: coarse)').matches;
// doar Chrome pe Android poate vibra din browser
export const OWN_DEVICE = touch && typeof navigator.vibrate === 'function';

if (OWN_DEVICE && location.hash.includes('key=')) {
  const fromLink = new URLSearchParams(location.hash.slice(1));
  const key = fromLink.get('key');
  if (key) localStorage.setItem(KEY_KEY, key);
  fromLink.delete('key');
  const rest = fromLink.toString();
  history.replaceState(null, '', location.pathname + location.search + (rest ? `#${rest}` : ''));
}

let socket = null;
let channel = null;
let hellos = 0;
let accepted = null;
let linking = null;
let linked = false;
let armed = false;
let current = null;

function failure(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function connect() {
  accepted ??= (async () => {
    const keys = await deviceKeys();
    if (keys === null) throw failure('no_https');
    const publicKey = await publicKeyOf(keys);
    return new Promise((resolve, reject) => {
      let greeted = false;
      const giveUp = (code) => {
        accepted = null;
        linking = null;
        linked = false;
        socket.disconnect();
        reject(failure(code));
      };
      socket = io({ forceNew: true, auth: { role: 'device', v: VERSION, publicKey, name: 'Telefon', haptics: true } });
      socket.on('connect', () => {
        greeted = false;
      });
      socket.on('device:challenge', async (challenge, ack) => {
        hellos += 1;
        const mine = hellos;
        let answered;
        try {
          answered = await answerChallenge(keys, challenge, localStorage.getItem(KEY_KEY));
        } catch {
          return;
        }
        if (mine !== hellos) return;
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
          return;
        }
        if (greeted) return;
        greeted = true;
        localStorage.removeItem(KEY_KEY);
        if (armed) socket.emit('device:ready', {});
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

export function linkOwnDevice() {
  linking ??= (async () => {
    await connect();
    for (let tries = 0; ; tries += 1) {
      const { token } = await createPairLink();
      const reply = await socket.timeout(5000).emitWithAck('device:pair', token).catch(() => null);
      if (reply?.ok) break;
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

export const ownDeviceLinked = () => linked;

export async function armOwnDevice() {
  armed = true;
  await socket?.timeout(3000).emitWithAck('device:ready', {}).catch(() => null);
}

export function replayOwnDevice() {
  if (!current || current.replays >= 1) return false;
  current.replays += 1;
  navigator.vibrate(current.pattern);
  return true;
}
