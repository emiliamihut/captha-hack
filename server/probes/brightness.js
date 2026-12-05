import { randomInt, randomUUID } from 'node:crypto';
import { CODE_LENGTH, MAX_DIGIT, OBSERVE_MS, WINDOW_MS } from '../../shared/brightness.js';
import { HttpError } from '../errors.js';

function challenge(step, playId) {
  return { playId, length: CODE_LENGTH, maxDigit: MAX_DIGIT, step, observeMs: OBSERVE_MS, windowMs: WINDOW_MS };
}
function play(ctx) {
  const s = ctx.secret;
  s.playId = randomUUID();
  const sent = ctx.sendToDevice('play', { id: s.playId, digit: s.code[s.answers.length] });
  s.started = ctx.now();
  return sent;
}
function unclear(note) { return { result: { verdict: 'unclear', score: null, details: { note } } }; }

export default {
  id: 'brightness',
  title: 'Verificare prin lumină',
  description: 'Numără de câte ori scade luminozitatea fizică și revine la nivelul inițial.',
  needsDevice: true,
  maxAttempts: 3,
  ttlMs: CODE_LENGTH * WINDOW_MS + 5000,
  start(ctx) {
    ctx.secret.code = Array.from({ length: CODE_LENGTH }, () => randomInt(1, MAX_DIGIT + 1));
    ctx.secret.answers = [];
    if (!play(ctx)) throw new HttpError(409, 'brightness_unavailable', 'Helperul de luminozitate nu este disponibil sau încă redă o secvență.');
    return challenge(1, ctx.secret.playId);
  },
  submit(ctx, payload) {
    const digit = payload?.digit;
    if (!Number.isInteger(digit) || digit < 1 || digit > MAX_DIGIT) throw new HttpError(400, 'bad_payload', `Alege o cifră între 1 și ${MAX_DIGIT}.`);
    const s = ctx.secret;
    const ms = ctx.now() - s.started;
    if (ms > WINDOW_MS) return unclear('Timpul a expirat.');
    // Same timing rule for every possible digit, regardless of correctness.
    if (ms < OBSERVE_MS) throw new HttpError(409, 'brightness_wait', 'Așteaptă sfârșitul intervalului de observare.');
    const playback = ctx.brightnessPlayback(s.playId, s.started + OBSERVE_MS);
    if (playback === 'pending') {
      ctx.sendToDevice('cancel', { id: s.playId });
      return unclear('Dispozitivul nu a terminat în intervalul de observare. Reia proba.');
    }
    if (playback !== 'ok') return unclear('Helperul nu a confirmat redarea. Verifică dispozitivul și reia proba.');
    s.answers.push(digit === s.code[s.answers.length]);
    if (s.answers.length < CODE_LENGTH) {
      if (!play(ctx)) return unclear('Dispozitivul nu mai este disponibil.');
      return { next: challenge(s.answers.length + 1, s.playId) };
    }
    const passed = s.answers.every(Boolean);
    // Do not reveal the correct digits or how many were correct.
    return { result: { verdict: passed ? 'human' : 'unclear', score: passed ? 1 : 0,
      details: { note: passed ? 'Codul a fost reprodus corect.' : 'Codul nu a fost reprodus corect.' } } };
  },
};
