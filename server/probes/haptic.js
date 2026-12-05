import { randomInt } from 'node:crypto';
import { CODE_LENGTH, MAX_DIGIT, WINDOW_MS, digitPattern, playMs } from '../../shared/haptic.js';
import { HttpError } from '../errors.js';

// Proba haptica, cifra cu cifra:
//   - codul se face pe server si pleaca doar spre dispozitiv, ca tipar de vibratii
//   - fiecare cifra are aceeasi fereastra de timp, oricare ar fi ea
//   - pe parcurs pagina nu afla nimic (nici cifra, nici daca a nimerit-o); verdictul vine la final
//   - o cifra corecta sosita inainte sa se termine vibratia ei nu a fost simtita: "bot"

/** Ce vede pagina la fiecare pas. */
function challenge(step) {
  return { length: CODE_LENGTH, maxDigit: MAX_DIGIT, step, windowMs: WINDOW_MS };
}

/** Trimite dispozitivului cifra urmatoare. Intoarce false daca dispozitivul lipseste. */
function playNext(ctx) {
  const { secret } = ctx;
  const index = secret.answers.length;
  const sent = ctx.sendToDevice('play', {
    step: index + 1,
    of: CODE_LENGTH,
    pattern: digitPattern(secret.code[index]),
    windowMs: WINDOW_MS,
  });
  secret.stepStartedAt = ctx.now();
  return sent;
}

/** Inchide proba: dispozitivul afla ca s-a terminat, pagina primeste verdictul. */
function finish(ctx, verdict, score, details) {
  ctx.sendToDevice('end', {});
  return { result: { verdict, score, details } };
}

function judge(ctx) {
  const { answers } = ctx.secret;
  const correct = answers.filter((answer) => answer.correct).length;
  const details = { correct, of: CODE_LENGTH, times: answers.map((answer) => answer.ms) };
  if (answers.some((answer) => answer.early)) {
    return finish(ctx, 'bot', 0, {
      ...details,
      note: 'O cifră corectă a sosit înainte să se termine vibrația ei. Un om nu ar fi putut s-o simtă.',
    });
  }
  if (correct === CODE_LENGTH) {
    return finish(ctx, 'human', 1, { ...details, note: 'Toate cifrele corecte.' });
  }
  // Un cod gresit nu dovedeste un bot, doar ca nu am putut confirma un om.
  return finish(ctx, 'unclear', correct / CODE_LENGTH, {
    ...details,
    note: `${correct} din ${CODE_LENGTH} cifre corecte.`,
  });
}

export default {
  id: 'haptic',
  title: 'Cod prin vibrații',
  description: 'Simți cifrele ca vibrații, pe telefon sau pe trackpad, una câte una, și le apeși aici. Pagina nu le primește niciodată.',
  needsDevice: true,
  maxAttempts: 3,
  // fiecare cifra poate folosi toata fereastra, plus rezerva pentru retea
  ttlMs: CODE_LENGTH * WINDOW_MS + 5_000,

  start(ctx) {
    ctx.secret.code = Array.from({ length: CODE_LENGTH }, () => randomInt(1, MAX_DIGIT + 1));
    ctx.secret.answers = [];
    if (!playNext(ctx)) {
      throw new HttpError(409, 'device_required', 'Dispozitivul s-a deconectat. Redeschide pagina lui.');
    }
    return challenge(1);
  },

  submit(ctx, payload) {
    const { digit } = payload;
    if (!(Number.isInteger(digit) && digit >= 1 && digit <= MAX_DIGIT)) {
      throw new HttpError(400, 'bad_payload', `Trimite { digit } cu o cifră între 1 și ${MAX_DIGIT}.`);
    }
    const { secret } = ctx;
    const index = secret.answers.length;
    const ms = ctx.now() - secret.stepStartedAt;
    if (ms > WINDOW_MS) {
      return finish(ctx, 'unclear', 0, { reason: 'timeout', note: `Timpul pentru cifra ${index + 1} a expirat.` });
    }

    const expected = secret.code[index];
    const correct = digit === expected;
    // corecta inainte de sfarsitul vibratiei: raspunsul nu a venit din vibratie
    secret.answers.push({ correct, early: correct && ms < playMs(expected), ms });

    if (secret.answers.length === CODE_LENGTH) return judge(ctx);
    if (!playNext(ctx)) {
      return finish(ctx, 'unclear', 0, { reason: 'device_lost', note: 'Dispozitivul s-a deconectat în timpul probei.' });
    }
    // Acelasi raspuns pentru cifra corecta sau gresita: pagina nu afla nimic pe parcurs.
    return { next: challenge(secret.answers.length + 1) };
  },
};
