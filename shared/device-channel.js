// Canalul catre dispozitiv, v2. Dispozitivul are o cheie P-256, iar tot ce ii trimit probele
// ajunge criptat pentru ea. Aici e partea de dispozitiv (WebCrypto): pagina de telefon si testele.
// Serverul (server/channel.py) si playerul de trackpad (player.swift) fac aceiasi pasi.
//
//   salut       serverul trimite { v, nonce, key, enrolled }; key e cheia lui efemera
//   chei        HKDF-SHA256(ECDH(dispozitiv, key), salt = nonce, info = LABEL | key | cheia dispozitivului)
//               64 de octeti: primii 32 pentru dovada, ultimii 32 pentru criptare
//   dovada      HMAC-SHA256(cheia de dovada, "proof"): doar cine are cheia privata o poate face
//   inscriere   HMAC-SHA256(cheia de inscriere, ENROLL_LABEL | nonce | key | cheia dispozitivului)
//   cadru       { n, data }: AES-256-GCM, iv = 4 zerouri | n pe 8 octeti, aad = numele evenimentului
//               n creste la fiecare cadru; textul clar are mereu un multiplu de FRAME_BYTES,
//               ca lungimea sa nu spuna ce cifra e inauntru
//
// Tot ce trimite serverul unui dispozitiv primit pleaca in cadre: 'probe' (mesajele probelor) si
// 'device:state' (codul de legare). Un cadru se deschide doar ca evenimentul pentru care a fost facut.
//
// Cheile publice sunt puncte necomprimate (65 de octeti). Tot ce e binar circula ca base64url.

export const VERSION = 2;
export const LABEL = 'esti-uman/device/v2';
export const ENROLL_LABEL = 'esti-uman/enroll/v2';
export const PROOF_TEXT = 'proof';
export const SEALED_EVENTS = ['probe', 'device:state'];
export const FRAME_BYTES = 256;
export const NONCE_BYTES = 32;
export const PUBLIC_KEY_BYTES = 65;

const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const HMAC = { name: 'HMAC', hash: 'SHA-256' };

const utf8 = (text) => new TextEncoder().encode(text);

function concat(...parts) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function toBase64Url(bytes) {
  let text = '';
  for (const byte of new Uint8Array(bytes)) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text) {
  if (typeof text !== 'string' || !/^[\w-]*$/.test(text)) throw new Error('bad base64url');
  const plain = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(plain, (char) => char.charCodeAt(0));
}

/** Mesajul ca octeti: lungimea pe 2 octeti, JSON-ul, apoi zerouri pana la un multiplu de FRAME_BYTES. */
export function pack(message) {
  const json = utf8(JSON.stringify(message));
  if (json.length > 0xffff) throw new Error('message too long');
  const out = new Uint8Array(Math.ceil((json.length + 2) / FRAME_BYTES) * FRAME_BYTES);
  out[0] = json.length >> 8;
  out[1] = json.length & 0xff;
  out.set(json, 2);
  return out;
}

export function unpack(bytes) {
  const length = bytes.length >= 2 ? (bytes[0] << 8) | bytes[1] : -1;
  if (length < 0 || length > bytes.length - 2) throw new Error('bad frame');
  return JSON.parse(new TextDecoder().decode(bytes.subarray(2, 2 + length)));
}

/** Pereche noua de chei. Cea privata nu poate fi scoasa din browser, nici de codul paginii. */
export function generateDeviceKey() {
  return crypto.subtle.generateKey(CURVE, false, ['deriveBits']);
}

/** Cheia publica asa cum o primeste serverul la conectare. */
export async function publicKeyOf(keys) {
  return toBase64Url(await crypto.subtle.exportKey('raw', keys.publicKey));
}

/**
 * Raspunsul la 'device:challenge'. Intoarce { reply, open }:
 *   reply                ce se trimite inapoi serverului: { proof } si, la inscriere, { enroll }
 *   open(event, frame)   mesajul din cadrul primit ca `event`; arunca la cadre straine, stricate,
 *                        reluate sau facute pentru alt eveniment
 */
export async function answerChallenge(keys, challenge, enrollKey) {
  const { subtle } = crypto;
  const nonce = fromBase64Url(challenge?.nonce);
  const serverRaw = fromBase64Url(challenge?.key);
  if (challenge.v !== VERSION || nonce.length !== NONCE_BYTES || serverRaw.length !== PUBLIC_KEY_BYTES) {
    throw new Error('bad challenge');
  }
  const deviceRaw = new Uint8Array(await subtle.exportKey('raw', keys.publicKey));
  const serverKey = await subtle.importKey('raw', serverRaw, CURVE, false, []);
  const shared = await subtle.deriveBits({ name: 'ECDH', public: serverKey }, keys.privateKey, 256);
  const material = await subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const info = concat(utf8(LABEL), serverRaw, deviceRaw);
  const okm = new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: nonce, info }, material, 512));
  const proofKey = await subtle.importKey('raw', okm.slice(0, 32), HMAC, false, ['sign']);
  const frameKey = await subtle.importKey('raw', okm.slice(32), 'AES-GCM', false, ['decrypt']);

  const reply = { proof: toBase64Url(await subtle.sign('HMAC', proofKey, utf8(PROOF_TEXT))) };
  if (!challenge.enrolled && enrollKey) {
    const key = await subtle.importKey('raw', utf8(enrollKey), HMAC, false, ['sign']);
    reply.enroll = toBase64Url(await subtle.sign('HMAC', key, concat(utf8(ENROLL_LABEL), nonce, serverRaw, deviceRaw)));
  }

  let last = 0; // numarul ultimului cadru deschis
  let queue = Promise.resolve(); // cadrele se deschid pe rand, in ordinea sosirii

  async function openNext(event, frame) {
    if (!SEALED_EVENTS.includes(event)) throw new Error('unknown event');
    if (!Number.isSafeInteger(frame?.n) || frame.n <= last) throw new Error('frame out of order');
    const iv = new Uint8Array(12);
    new DataView(iv.buffer).setBigUint64(4, BigInt(frame.n));
    const plain = await subtle.decrypt({ name: 'AES-GCM', iv, additionalData: utf8(event) }, frameKey, fromBase64Url(frame.data));
    last = frame.n;
    return unpack(new Uint8Array(plain));
  }

  function open(event, frame) {
    const opened = queue.then(() => openNext(event, frame));
    queue = opened.catch(() => {});
    return opened;
  }

  return { reply, open };
}
