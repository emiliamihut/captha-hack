import { randomInt, randomUUID } from 'node:crypto';
import { HttpError } from '../errors.js';

// Ecou: schelet minim, care merge cap-coadă.
//
// Ce face deja: alege forma și punctul de start pe server, verifică forma datelor primite
// și salvează sesiunea în data/ecou/.
// Ce rămâne de construit: măsurătorile și scorul (shared/analysis/), apoi verdictul de aici.

const SHAPES = [
  { id: 'heart', prompt: 'Desenează o inimă dintr-o singură mișcare' },
  { id: 'star', prompt: 'Desenează o stea în cinci colțuri dintr-o singură mișcare' },
  { id: 'eight', prompt: 'Desenează cifra opt dintr-o singură mișcare' },
  { id: 'spiral', prompt: 'Desenează o spirală cu trei rotiri' },
];
const ATTEMPTS = 2;
const MAX_ATTEMPTS_SENT = 3;
const MIN_POINTS = 8;
const MAX_POINTS = 5000;

const bad = (message) => new HttpError(400, 'bad_payload', message);

const label = (value, fallback) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, 40) : fallback;

function readAttempt(raw) {
  const points = raw?.points;
  if (!Array.isArray(points) || points.length < MIN_POINTS || points.length > MAX_POINTS) {
    throw bad(`Fiecare încercare are între ${MIN_POINTS} și ${MAX_POINTS} de puncte.`);
  }
  for (const point of points) {
    if (!Array.isArray(point) || point.length !== 3 || !point.every(Number.isFinite)) {
      throw bad('Un punct e [x, y, milisecunde de la apăsare].');
    }
  }
  return { points, pointerType: label(raw.pointerType, 'unknown'), trusted: raw.trusted === true };
}

export default {
  id: 'ecou',
  title: 'Ecou',
  description: 'Desenezi aceeași formă de două ori, pe nevăzute. Contează cum diferă cele două încercări.',
  needsDevice: false,
  maxAttempts: 5,
  ttlMs: 3 * 60_000,

  start(ctx) {
    const shape = SHAPES[randomInt(SHAPES.length)];
    // Punctul de start, ca fracțiune din lățimea și înălțimea pânzei.
    const start = [randomInt(25, 76) / 100, randomInt(25, 76) / 100];
    ctx.secret.challenge = { shape: shape.id, start };
    return { shape: shape.id, prompt: shape.prompt, start, attempts: ATTEMPTS };
  },

  async submit(ctx, payload) {
    const sent = payload.attempts;
    if (!Array.isArray(sent) || sent.length < ATTEMPTS || sent.length > MAX_ATTEMPTS_SENT) {
      throw bad(`Trimite { attempts } cu ${ATTEMPTS} sau ${MAX_ATTEMPTS_SENT} încercări.`);
    }
    const attempts = sent.map(readAttempt);

    await ctx.save({
      id: randomUUID(),
      // Cine a desenat: „human”, numele unui imitator sau „test”. Eticheta o pune cine colectează.
      kind: label(payload.kind, 'unlabeled'),
      device: label(payload.device, 'unknown'),
      challenge: ctx.secret.challenge,
      attempts,
      createdAt: new Date().toISOString(),
    });

    // TODO: măsurători + scor. Până atunci proba nu se pronunță.
    return {
      result: {
        verdict: 'unclear',
        score: null,
        details: {
          points: attempts.map((attempt) => attempt.points.length),
          note: 'Traseele au fost salvate. Analiza nu e implementată încă.',
        },
      },
    };
  },
};
