import { randomInt, randomUUID } from 'node:crypto';
import { analyzeEcou } from '../analyze-ecou.js';
import { HttpError } from '../errors.js';

const SHAPES = [
  { id: 'circle', prompt: 'Desenează un cerc dintr-o singură mișcare' },
  { id: 'heart', prompt: 'Desenează o inimă dintr-o singură mișcare' },
  { id: 'star', prompt: 'Desenează o stea în cinci colțuri dintr-o singură mișcare' },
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
  const legacy = Array.isArray(points[0]);
  let lastTime = 0;
  let firstX;
  let firstY;
  let moved = false;
  const cleanPoints = points.map((point, index) => {
    const coords = legacy
      ? point
      : point && !Array.isArray(point) && [point.x, point.y, point.t];
    if (!Array.isArray(coords) || coords.length !== 3 || !coords.every(Number.isFinite)) {
      throw bad('Punctele trebuie să aibă coordonate și timestamp în milisecunde.');
    }
    const [x, y, t] = coords;
    if (Math.abs(x) > 1e6 || Math.abs(y) > 1e6 || t < lastTime || t > 180000) {
      throw bad('Coordonatele sau timestampurile sunt în afara intervalului acceptat.');
    }
    lastTime = t;
    if (index === 0) {
      firstX = x;
      firstY = y;
    }
    moved ||= x !== firstX || y !== firstY;
    if (legacy) return coords;

    const clean = { x, y, t };
    for (const key of ['pressure', 'width', 'height', 'tiltX', 'tiltY']) {
      if (Number.isFinite(point[key])) clean[key] = point[key];
    }
    if (['pointerdown', 'pointermove', 'pointerup'].includes(point.type)) clean.type = point.type;
    return clean;
  });
  if (!moved) throw bad('Traseul trebuie să conțină mișcare.');

  const attempt = { points: cleanPoints, pointerType: label(raw.pointerType, 'unknown'), trusted: raw.trusted === true };
  if (Number.isFinite(raw.reactionTime) && raw.reactionTime >= 0) attempt.reactionTime = raw.reactionTime;
  if (!legacy) attempt.duration = lastTime - cleanPoints[0].t;
  return attempt;
}

export default {
  id: 'ecou',
  title: 'Ecou',
  description: 'Desenează forma o dată, apoi încearcă să reproduci din memorie primul desen cât mai fidel.',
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

    const record = {
      id: randomUUID(),
      kind: payload.kind === 'test' ? 'test' : 'unlabeled',
      device: label(payload.device, 'unknown'),
      challenge: ctx.secret.challenge,
      attempts,
      createdAt: new Date().toISOString(),
    };

    let analysis;
    try {
      analysis = await analyzeEcou(record);
    } catch (error) {
      ctx.log(new Error('Motorul Ecou nu a putut analiza traseele.', { cause: error }));
    }
    const spatial = analysis?.metrics.spatial;
    const comparison = spatial?.memory ?? null;
    await ctx.save({ ...record, comparison, analysis: analysis ?? null });
    return {
      preview: {
        comparison,
        ideals: spatial?.ideals,
        speedVariability: spatial?.speed_variability,
        samplingGap: analysis?.metrics.sampling_gap,
        compatibility: analysis?.calibrated ? analysis.score : null,
        alignedRmse: analysis?.metrics.pair?.aligned_rmse,
        verdict: analysis?.verdict,
      },
      result: {
        verdict: analysis?.verdict ?? 'unclear',
        details: comparison ? { note: `Reproducere din memorie: ${comparison.score.toFixed(1)} / 100.` }
          : { note: 'Traseele au fost salvate. Date insuficiente pentru compararea geometrică.' },
      },
    };
  },
};
