import { randomInt } from 'node:crypto';
import { HttpError } from '../errors.js';

// Proba haptică: schelet minim, care merge cap-coadă.
//
// Ce face deja: generează codul pe server, îl trimite doar dispozitivului și compară răspunsul.
// Ce rămâne de construit:
//   - redarea cifră cu cifră (submit întoarce { next } până la ultima cifră)
//   - fereastră fixă de timp pentru fiecare cifră, aceeași pentru orice cifră
//   - redarea propriu-zisă pe dispozitiv (web/device/device.js sau un helper)

const LENGTH = 4;
const MAX_DIGIT = 5;

export default {
  id: 'haptic',
  title: 'Cod prin vibrații',
  description: 'Simți un cod în mână și îl tastezi. Pagina nu îl primește niciodată.',
  needsDevice: true,
  maxAttempts: 3,
  ttlMs: 60_000,

  start(ctx) {
    const code = Array.from({ length: LENGTH }, () => randomInt(1, MAX_DIGIT + 1));
    ctx.secret.code = code;
    ctx.sendToDevice('play', { digits: code });
    return { length: LENGTH, maxDigit: MAX_DIGIT };
  },

  submit(ctx, payload) {
    const digits = payload.digits;
    const valid =
      Array.isArray(digits) &&
      digits.length === LENGTH &&
      digits.every((digit) => Number.isInteger(digit) && digit >= 1 && digit <= MAX_DIGIT);
    if (!valid) {
      throw new HttpError(400, 'bad_payload', `Trimite { digits } cu ${LENGTH} cifre între 1 și ${MAX_DIGIT}.`);
    }
    const correct = digits.every((digit, index) => digit === ctx.secret.code[index]);
    // Un cod greșit nu dovedește un bot, doar că nu am putut confirma un om.
    return { result: { verdict: correct ? 'human' : 'unclear', score: correct ? 1 : 0 } };
  },
};
