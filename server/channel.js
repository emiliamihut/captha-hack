import { createCipheriv, createECDH, createHash, createHmac, ECDH, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  ENROLL_LABEL,
  LABEL,
  NONCE_BYTES,
  PROOF_TEXT,
  PUBLIC_KEY_BYTES,
  VERSION,
  pack,
} from '../shared/device-channel.js';

// Partea de server a canalului catre dispozitiv. Pasii sunt descrisi in shared/device-channel.js.

const CURVE = 'prime256v1';
const KEY_TEXT_LENGTH = Math.ceil((PUBLIC_KEY_BYTES * 4) / 3);

/** Cheia publica trimisa de dispozitiv, ca { raw, text, id }, sau null daca nu e un punct P-256. */
export function parsePublicKey(text) {
  if (typeof text !== 'string' || text.length !== KEY_TEXT_LENGTH) return null;
  const raw = Buffer.from(text, 'base64url');
  if (raw.length !== PUBLIC_KEY_BYTES || raw[0] !== 4) return null;
  try {
    ECDH.convertKey(raw, CURVE); // arunca daca punctul nu e pe curba
  } catch {
    return null;
  }
  return {
    raw,
    text: raw.toString('base64url'),
    id: createHash('sha256').update(raw).digest('base64url').slice(0, 16),
  };
}

function same(given, expected) {
  if (typeof given !== 'string') return false;
  const bytes = Buffer.from(given, 'base64url');
  return bytes.length === expected.length && timingSafeEqual(bytes, expected);
}

/**
 * Salutul unei conexiuni de dispozitiv: chei noi la fiecare conectare.
 *   challenge                    ce primeste dispozitivul (fara `enrolled`, pe care il pune apelantul)
 *   proves(reply)                dispozitivul are cheia privata
 *   enrolls(reply, enrollKey)    dispozitivul stie cheia de inscriere
 *   seal(event, message)         cadrul criptat pentru acest dispozitiv, legat de numele evenimentului
 */
export function createHandshake(deviceRaw) {
  const ecdh = createECDH(CURVE);
  const serverRaw = ecdh.generateKeys();
  const shared = ecdh.computeSecret(deviceRaw);
  const nonce = randomBytes(NONCE_BYTES);
  const info = Buffer.concat([Buffer.from(LABEL), serverRaw, deviceRaw]);
  const okm = Buffer.from(hkdfSync('sha256', shared, nonce, info, 64));
  const proof = createHmac('sha256', okm.subarray(0, 32)).update(PROOF_TEXT).digest();
  const frameKey = okm.subarray(32);
  let count = 0;

  return {
    challenge: { v: VERSION, nonce: nonce.toString('base64url'), key: serverRaw.toString('base64url') },

    proves: (reply) => same(reply?.proof, proof),

    enrolls(reply, enrollKey) {
      const expected = createHmac('sha256', enrollKey)
        .update(Buffer.concat([Buffer.from(ENROLL_LABEL), nonce, serverRaw, deviceRaw]))
        .digest();
      return same(reply?.enroll, expected);
    },

    seal(event, message) {
      count += 1;
      const iv = Buffer.alloc(12);
      iv.writeBigUInt64BE(BigInt(count), 4);
      const cipher = createCipheriv('aes-256-gcm', frameKey, iv);
      cipher.setAAD(Buffer.from(event));
      const data = Buffer.concat([cipher.update(pack(message)), cipher.final(), cipher.getAuthTag()]);
      return { n: count, data: data.toString('base64url') };
    },
  };
}
