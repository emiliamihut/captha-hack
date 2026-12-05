import { createHash, randomInt } from 'node:crypto';
import { HttpError } from './errors.js';

// Canalul în timp real. Două feluri de conexiuni:
//   pagina       știe id-ul sesiunii; primește „session:update” și mesajele probelor pentru pagină
//   dispozitivul telefon sau helper; primește mesajele probelor pentru dispozitiv
//
// Dispozitivul se conectează singur și afișează un cod scurt. Omul tastează codul în pagină
// și așa îl leagă de sesiune. Dispozitivul nu află niciodată id-ul sesiunii, iar pagina nu
// primește niciodată ce i se trimite dispozitivului.

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // fără 0/O și 1/I/L
const CODE_LENGTH = 4;

const pageRoom = (sessionId) => `page:${sessionId}`;

function cleanName(name) {
  const text = typeof name === 'string' ? name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40) : '';
  return text || 'Dispozitiv';
}

export function createDevices({ io, sessions, config }) {
  const devices = new Map(); // id → { id, name, code, socket, sessionId }

  function newCode() {
    for (;;) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i += 1) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (![...devices.values()].some((device) => device.code === code)) return code;
    }
  }

  function tell(device) {
    device.socket?.emit('device:state', {
      paired: device.sessionId !== null,
      code: device.code,
      name: device.name,
    });
  }

  /** Pagina își recitește sesiunea prin HTTP când primește semnalul. */
  function notifyPage(sessionId) {
    io.to(pageRoom(sessionId)).emit('session:update');
  }

  function bind(device, session) {
    device.sessionId = session.id;
    device.code = null;
    session.deviceId = device.id;
    tell(device);
    notifyPage(session.id);
  }

  /** Desface legătura. Dispozitivul conectat primește un cod nou; cel deconectat e uitat. */
  function unbind(device) {
    const sessionId = device.sessionId;
    if (sessionId === null) return;
    device.sessionId = null;
    const session = sessions.get(sessionId);
    if (session?.deviceId === device.id) session.deviceId = null;
    if (device.socket) {
      device.code = newCode();
      tell(device);
    } else {
      devices.delete(device.id);
    }
    notifyPage(sessionId);
  }

  function attach(socket) {
    const { deviceId, name } = socket.data;
    let device = devices.get(deviceId);
    if (!device) {
      device = { id: deviceId, name, code: null, socket: null, sessionId: null };
      devices.set(deviceId, device);
    }
    // Același dispozitiv deschis a doua oară: rămâne ultima conexiune.
    const previous = device.socket;
    device.socket = socket;
    device.name = name;
    previous?.disconnect(true);

    if (device.sessionId !== null && !sessions.get(device.sessionId)) unbind(device);
    if (device.sessionId === null && device.code === null) device.code = newCode();
    tell(device);
    if (device.sessionId !== null) notifyPage(device.sessionId);

    socket.on('device:release', () => unbind(device));
    socket.on('disconnect', () => {
      if (device.socket !== socket) return;
      device.socket = null;
      // Legătura rămâne, ca un telefon care a adormit să poată reveni în aceeași sesiune.
      if (device.sessionId === null) devices.delete(device.id);
      else notifyPage(device.sessionId);
    });
  }

  io.use((socket, next) => {
    const auth = socket.handshake.auth ?? {};
    if (auth.role === 'page') {
      const session = sessions.get(auth.sessionId);
      if (!session) return next(new Error('session_not_found'));
      socket.data.role = 'page';
      socket.data.sessionId = session.id;
      return next();
    }
    if (auth.role === 'device') {
      if (config.deviceKey && auth.key !== config.deviceKey) return next(new Error('device_key_required'));
      if (typeof auth.token !== 'string' || auth.token.length < 32 || auth.token.length > 200) {
        return next(new Error('bad_device_token'));
      }
      socket.data.role = 'device';
      // Tokenul e secretul dispozitivului. Același token înseamnă același dispozitiv la reconectare.
      socket.data.deviceId = createHash('sha256').update(auth.token).digest('base64url').slice(0, 16);
      socket.data.name = cleanName(auth.name);
      return next();
    }
    return next(new Error('bad_role'));
  });

  io.on('connection', (socket) => {
    if (socket.data.role === 'page') socket.join(pageRoom(socket.data.sessionId));
    else attach(socket);
  });

  sessions.onRemove((session) => {
    const device = devices.get(session.deviceId);
    if (device) unbind(device);
  });

  return {
    /** Leagă de sesiune dispozitivul care afișează codul dat. */
    pair(session, rawCode) {
      if (devices.has(session.deviceId)) {
        throw new HttpError(409, 'device_already_bound', 'Sesiunea are deja un dispozitiv legat.');
      }
      session.pairTries += 1;
      if (session.pairTries > config.maxPairTries) {
        throw new HttpError(429, 'too_many_pair_tries', 'Prea multe coduri încercate. Pornește o sesiune nouă.');
      }
      const code = typeof rawCode === 'string' ? rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
      const device = [...devices.values()].find((item) => item.code !== null && item.code === code && item.socket);
      if (!device) throw new HttpError(404, 'device_not_found', 'Cod greșit sau dispozitiv deconectat.');
      bind(device, session);
    },

    /** Mută dispozitivul de pe o sesiune pe următoarea sesiune a aceluiași browser. */
    transfer(from, to) {
      const device = devices.get(from.deviceId);
      if (!device) return;
      from.deviceId = null;
      bind(device, to);
      notifyPage(from.id);
    },

    describe(session) {
      const device = devices.get(session.deviceId);
      return device ? { name: device.name, connected: device.socket !== null } : null;
    },

    isReady(session) {
      return Boolean(devices.get(session.deviceId)?.socket);
    },

    /** Întoarce false dacă sesiunea nu are un dispozitiv conectat. */
    sendToDevice(session, message) {
      const socket = devices.get(session.deviceId)?.socket;
      if (!socket) return false;
      socket.emit('probe', message);
      return true;
    },

    sendToPage(session, message) {
      io.to(pageRoom(session.id)).emit('probe', message);
    },

    notifyPage,
  };
}
