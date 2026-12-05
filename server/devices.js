import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { VERSION } from '../shared/device-channel.js';
import { createHandshake, parsePublicKey } from './channel.js';
import { HttpError } from './errors.js';

// Canalul în timp real. Două feluri de conexiuni:
//   pagina       știe id-ul sesiunii; primește „session:update” și mesajele probelor pentru pagină
//   dispozitivul telefon sau helper; primește mesajele probelor pentru dispozitiv
//
// Dispozitivul se conectează singur și afișează un cod scurt. Omul tastează codul în pagină
// și așa îl leagă de sesiune. Dispozitivul nu află niciodată id-ul sesiunii, iar pagina nu
// primește niciodată ce i se trimite dispozitivului.
//
// Pregatit = poate reda probele. Dispozitivul trimite 'device:ready' (telefonul abia dupa ce
// omul atinge ecranul, altfel browserul nu il lasa sa vibreze). Starea se pierde la deconectare.
//
// Legare prin QR: pagina cere un link de legare (/device/#pair=<token>). Telefonul care il
// deschide trimite 'device:pair' cu tokenul si e legat direct, fara cod tastat.
// Tokenul merge o singura data si expira.
//
// haptics: false la conectare = browserul nu poate vibra (iPhone). Nu ajunge niciodata pregatit,
// iar pagina spune de ce.
//
// Cine e dispozitiv: identitatea e o cheie publica P-256, nu un secret trimis pe fir.
//   - la conectare dispozitivul dovedeste ca are cheia privata ('device:challenge')
//   - doar cheile inscrise sunt primite; inscrierea cere cheia de inscriere a serverului
//   - mesajele probelor si starea (cu codul de legare) pleaca criptate pentru cheia
//     dispozitivului (shared/device-channel.js)
// Un program fara cheie inscrisa nu poate primi cifrele, nici daca asculta reteaua.
//
// Frana la ghicit: fiecare pornire de proba se numara pe dispozitiv. Dupa cateva porniri fara
// un "human", urmatoarea asteapta, de fiecare data de doua ori mai mult.

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // fără 0/O și 1/I/L
const CODE_LENGTH = 4;
const PAIR_LINK_TTL_MS = 10 * 60_000;
const HANDSHAKE_MS = 10_000; // cat asteptam dovada dupa conectare

const pageRoom = (sessionId) => `page:${sessionId}`;

/** Trimite `event` si asteapta confirmarea. Renunta la timp sau cand socketul pleaca. */
function ask(socket, event, payload, ms) {
  return new Promise((resolve, reject) => {
    const finish = (settle, value) => {
      clearTimeout(timer);
      socket.off('disconnect', gone);
      settle(value);
    };
    const gone = () => finish(reject, new Error('disconnected'));
    const timer = setTimeout(() => finish(reject, new Error('timeout')), ms);
    socket.once('disconnect', gone);
    socket.emit(event, payload, (reply) => finish(resolve, reply));
  });
}

function cleanName(name) {
  const text = typeof name === 'string' ? name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40) : '';
  return text || 'Dispozitiv';
}

export function createDevices({ io, sessions, enrollment, config }) {
  const devices = new Map(); // id → { id, name, code, socket, sessionId, ready, haptics }
  const pairLinks = new Map(); // token → { sessionId, expiresAt }
  const strikes = new Map(); // id → { count, at }: porniri de proba de la ultimul "human"

  /** Leaga dispozitivul de sesiunea din linkul QR. Intoarce un cod de eroare sau null. */
  function pairByLink(device, token) {
    const link = typeof token === 'string' ? pairLinks.get(token) : undefined;
    if (link) pairLinks.delete(token); // o singura folosire
    const session = link && link.expiresAt > config.now() ? sessions.get(link.sessionId) : undefined;
    if (!session) return 'pair_link_expired';
    if (device.sessionId === session.id) return null;
    if (devices.has(session.deviceId)) return 'device_already_bound';
    unbind(device); // scanarea muta telefonul de pe o sesiune veche pe cea noua
    bind(device, session);
    return null;
  }

  function newCode() {
    for (;;) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i += 1) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (![...devices.values()].some((device) => device.code === code)) return code;
    }
  }

  /** Criptat ca mesajele probelor: cine asculta reteaua nu afla codul de legare. */
  function tell(device) {
    const { socket } = device;
    if (!socket) return;
    const state = { paired: device.sessionId !== null, code: device.code, name: device.name };
    socket.emit('device:state', socket.data.seal('device:state', state));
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
      device = { id: deviceId, name, code: null, socket: null, sessionId: null, ready: false, haptics: true };
      devices.set(deviceId, device);
    }
    // Același dispozitiv deschis a doua oară: rămâne ultima conexiune.
    const previous = device.socket;
    device.socket = socket;
    device.name = name;
    device.haptics = socket.data.haptics;
    device.brightness = socket.data.brightness;
    device.localBrightness = socket.data.localBrightness === true;
    device.brightnessRun = null;
    device.ready = false; // conexiune noua: asteptam din nou 'device:ready'
    previous?.disconnect(true);

    if (device.sessionId !== null && !sessions.get(device.sessionId)) unbind(device);
    if (device.sessionId === null && device.code === null) device.code = newCode();
    tell(device);
    if (device.sessionId !== null) notifyPage(device.sessionId);

    socket.on('device:release', () => unbind(device));
    socket.on('device:pair', (token, ack) => {
      const error = device.socket === socket ? pairByLink(device, token) : 'stale_connection';
      if (typeof ack === 'function') ack(error ? { ok: false, error } : { ok: true });
    });
    // Ultimul argument poate fi confirmarea (ack): testele asteapta dupa ea.
    socket.on('device:ready', (...args) => {
      if (device.socket !== socket) return;
      device.ready = true;
      if (device.sessionId !== null) notifyPage(device.sessionId);
      const ack = args.at(-1);
      if (typeof ack === 'function') ack(true);
    });
    socket.on('device:brightness-complete', (msg) => {
      if (device.socket !== socket || !device.brightness || device.brightnessRun?.id !== msg?.id || device.brightnessRun?.status !== 'pending') return;
      device.brightnessRun.status = msg.ok === true ? 'ok' : 'failed';
      device.brightnessRun.completedAt = config.now();
    });
    socket.on('disconnect', () => {
      if (device.socket !== socket) return;
      device.brightnessRun = null;
      device.socket = null;
      device.ready = false;
      // Legătura rămâne, ca un telefon care a adormit să poată reveni în aceeași sesiune.
      if (device.sessionId === null) devices.delete(device.id);
      else notifyPage(device.sessionId);
    });
  }

  /**
   * Primeste dispozitivul doar daca dovedeste ca are cheia privata si e inscris
   * (sau se inscrie acum, cu cheia de inscriere). Pana atunci nu e legat de nimic.
   */
  async function admit(socket) {
    const { key } = socket.data;
    const refuse = (error) => {
      socket.emit('device:refused', { error });
      socket.disconnect(true);
    };

    let handshake;
    let reply;
    try {
      handshake = createHandshake(key.raw);
      reply = await ask(socket, 'device:challenge', { ...handshake.challenge, enrolled: enrollment.has(key) }, HANDSHAKE_MS);
    } catch {
      refuse('handshake_failed'); // fara raspuns la timp
      return;
    }
    if (!socket.connected) return;
    if (!handshake.proves(reply)) {
      refuse('bad_proof');
      return;
    }
    if (!enrollment.has(key)) {
      if (!handshake.enrolls(reply, enrollment.key)) {
        refuse(reply?.enroll === undefined ? 'not_enrolled' : 'bad_enroll_key');
        return;
      }
      if (!enrollment.add(key, socket.data.name)) {
        refuse('too_many_devices');
        return;
      }
    }
    socket.data.seal = handshake.seal;
    attach(socket);
  }

  /** Cat mai are de asteptat dispozitivul sesiunii pana la urmatoarea proba, in ms. */
  function cooldownMs(session) {
    const entry = strikes.get(session.deviceId);
    if (!entry || entry.count < config.deviceFreeRuns) return 0;
    const wait = Math.min(config.deviceCooldownMs * 2 ** (entry.count - config.deviceFreeRuns), config.deviceCooldownMaxMs);
    return Math.max(0, entry.at + wait - config.now());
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
      // Aceeasi cheie inseamna acelasi dispozitiv la reconectare. Dovada vine in admit().
      const key = auth.v === VERSION ? parsePublicKey(auth.publicKey) : null;
      if (!key) return next(new Error('bad_device_key'));
      socket.data.role = 'device';
      socket.data.key = key;
      socket.data.deviceId = key.id;
      socket.data.name = cleanName(auth.name);
      socket.data.brightness = auth.brightness === true;
      // Only the helper spawned by our local launcher knows this per-launch token.
      const token = process.env.BRIGHTNESS_LOCAL_TOKEN;
      const loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(socket.handshake.address);
      socket.data.localBrightness = Boolean(socket.data.brightness && loopback && token && /^[a-f0-9]{64}$/.test(token) && typeof auth.localToken === 'string' && /^[a-f0-9]{64}$/.test(auth.localToken) && timingSafeEqual(Buffer.from(token, 'hex'), Buffer.from(auth.localToken, 'hex')));
      socket.data.haptics = !socket.data.brightness && auth.haptics !== false; // helperii care nu spun nimic pot vibra
      return next();
    }
    return next(new Error('bad_role'));
  });

  io.on('connection', (socket) => {
    if (socket.data.role === 'page') socket.join(pageRoom(socket.data.sessionId));
    else admit(socket).catch(config.log);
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

    /** Token nou pentru linkul de legare din QR. Unul singur pe sesiune: cel vechi nu mai merge. */
    pairLink(session) {
      const time = config.now();
      for (const [token, link] of pairLinks) {
        if (link.sessionId === session.id || link.expiresAt <= time) pairLinks.delete(token);
      }
      const token = randomBytes(16).toString('base64url');
      pairLinks.set(token, { sessionId: session.id, expiresAt: time + PAIR_LINK_TTL_MS });
      return { token, ttlMs: PAIR_LINK_TTL_MS };
    },

    /** Pagina renunta la dispozitivul legat. Daca e conectat, primeste un cod nou de legare. */
    release(session) {
      const device = devices.get(session.deviceId);
      if (device) unbind(device);
      session.deviceId = null;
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
      if (!device) return null;
      const connected = device.socket !== null;
      return { name: device.name, connected, ready: connected && device.ready, haptics: device.haptics, ...(device.brightness ? { brightness: true } : {}) };
    },

    /** Întoarce false dacă sesiunea nu are un dispozitiv conectat. */
    autoPairBrightness(session) {
      const candidates = [...devices.values()].filter(d => d.localBrightness && d.brightness && d.socket && d.ready);
      if (candidates.length !== 1) throw new HttpError(409, 'brightness_local_unavailable', 'Helperul local nu este pregătit. Verifică terminalul npm run dev și suportul ecranului.');
      const target = candidates[0];
      if (target.sessionId === session.id && session.deviceId === target.id) return;
      if (target.brightnessRun?.status === 'pending') throw new HttpError(409, 'brightness_local_busy', 'Helperul redă deja o secvență.');
      const previousSession = sessions.get(target.sessionId);
      const previousRun = previousSession?.probes.get('brightness')?.run;
      if (previousRun && previousRun.deadline > config.now()) throw new HttpError(409, 'brightness_local_busy', 'O altă verificare prin lumină este încă activă.');
      const old = devices.get(session.deviceId);
      const oldRun = session.probes.get('haptic')?.run;
      if (old && oldRun && oldRun.deadline > config.now()) throw new HttpError(409, 'brightness_local_busy', 'Încheie mai întâi proba haptică activă.');
      if (old) unbind(old);
      unbind(target);
      bind(target, session);
    },

    brightnessPlayback(session, id, completedBy = Infinity) {
      const d = devices.get(session.deviceId);
      const run = d?.brightnessRun;
      if (!d?.socket || run?.id !== id || run?.sessionId !== session.id) return 'lost';
      if (run.completedAt > completedBy) return 'failed';
      return run.status;
    },

    sendToDevice(session, message) {
      const device = devices.get(session.deviceId);
      const socket = device?.socket;
      if (!socket) return false;
      if (message.probe === 'brightness' && message.type === 'play') {
        if (!device.brightness || !device.ready || device.brightnessRun?.status === 'pending') return false;
        device.brightnessRun = { id: message.payload.id, sessionId: session.id, status: 'pending' };
      }
      socket.emit('probe', socket.data.seal('probe', message)); // criptat: doar dispozitivul il poate citi
      return true;
    },

    cooldownMs,

    /** O proba a pornit pe dispozitivul sesiunii. */
    runStarted(session) {
      if (session.deviceId === null) return;
      const count = (strikes.get(session.deviceId)?.count ?? 0) + 1;
      strikes.set(session.deviceId, { count, at: config.now() });
    },

    /** Proba a confirmat un om: dispozitivul porneste din nou de la zero. */
    runPassed(session) {
      strikes.delete(session.deviceId);
    },

    sendToPage(session, message) {
      io.to(pageRoom(session.id)).emit('probe', message);
    },

    notifyPage,
  };
}
