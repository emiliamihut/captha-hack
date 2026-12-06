import { randomInt, randomUUID } from 'node:crypto';
import { analyzeEcou } from '../analyze-ecou.js';
import { createReplayMemory } from '../ecou-replay.js';
import { judge } from '../ecou-verdict.js';
import { HttpError } from '../errors.js';

const SHAPES = [
  { id: 'circle', prompt: 'Desenează un cerc dintr-o singură mișcare' },
  { id: 'heart', prompt: 'Desenează o inimă dintr-o singură mișcare' },
  { id: 'star', prompt: 'Desenează o stea în cinci colțuri dintr-o singură mișcare' },
];
// Doua figuri diferite, fiecare desenata de doua ori: patru desene pe sesiune.
const ROUNDS = 2;
const ATTEMPTS = 2;
const TOTAL = ROUNDS * ATTEMPTS;
// cat de departe e al doilea punct de pornire de primul, ca fractiune din panza
const START_GAP = 0.12;
const MIN_POINTS = 8;
const MAX_POINTS = 5000;

const MAX_APPROACH = 600;
const MAX_MISSES = 20;
const MAX_TIMELINE = 200;
const MAX_MOTION = 1500;
// Coloanele pe care pagina le poate trimite pe langa puncte, aliniate cu ele.
const CHANNELS = [
  'raw', 'arrival', 'frame', 'buttons', 'movementX', 'movementY', 'screenX', 'screenY',
  'twist', 'tangentialPressure', 'altitudeAngle', 'azimuthAngle',
];
const ENV_NUMBERS = ['dpr', 'scale', 'maxTouchPoints', 'frameMs'];
const ENV_PAIRS = ['viewport', 'screen'];
const ENV_FLAGS = ['anyFine', 'anyCoarse', 'hover', 'coalesced', 'secure', 'webdriver'];
const ENV_LABELS = ['pointer', 'motion'];

const bad = (message) => new HttpError(400, 'bad_payload', message);

const timeOf = (point) => (Array.isArray(point) ? point[2] : point.t);

const label = (value, fallback) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, 40) : fallback;

// Datele de mai jos sunt optionale: ce nu are forma asteptata e lasat deoparte, nu refuzat.
const number = (value) => Number.isFinite(value) && Math.abs(value) < 1e9;
const cell = (value) => value === null || number(value);
const count = (value) => Number.isInteger(value) && value >= 0 && value < 1e6;

/** Un sir de exact `length` numere. */
const numbers = (value, length) =>
  Array.isArray(value) && value.length === length && value.every(number) ? value : undefined;

/** Randuri de cate `width` numere (sau null), cel mult `max`. */
const rows = (value, width, max) =>
  Array.isArray(value) && value.length <= max
    && value.every((row) => Array.isArray(row) && row.length === width && row.every(cell)) ? value : undefined;

/** Pastreaza din `entries` doar valorile care exista. */
const defined = (entries) => Object.fromEntries(entries.filter(([, value]) => value !== undefined));

function readExtras(raw, length) {
  const channels = defined(CHANNELS.map((key) => {
    const column = raw.channels?.[key];
    return [key, Array.isArray(column) && column.length === length && column.every(cell) ? column : undefined];
  }));
  const { ready, down, up, click, stop } = raw.times ?? {};
  // desenul pornit si oprit cu cate un clic: cand au fost clicurile
  const clicks = numbers(click, 2) && number(stop) ? { click, stop } : {};
  const { cancel, short } = raw.discarded ?? {};
  return defined([
    ['channels', Object.keys(channels).length > 0 ? channels : undefined],
    ['board', numbers(raw.board, 4)],
    ['dot', numbers(raw.dot, 2)],
    ['times', [ready, down, up].every(number) ? { ready, down, up, ...clicks } : undefined],
    ['approach', rows(raw.approach, 4, MAX_APPROACH)],
    ['approachType', label(raw.approachType)],
    ['misses', rows(raw.misses, 3, MAX_MISSES)],
    ['discarded', count(cancel) && count(short) ? { cancel, short } : undefined],
    ['extraPointers', count(raw.extraPointers) ? raw.extraPointers : undefined],
    ['mode', ['hold', 'toggle'].includes(raw.mode) ? raw.mode : undefined],
    ['truncated', raw.truncated === true ? true : undefined],
  ]);
}

/** Ce spune pagina despre sesiune: mediul, intreruperile si senzorii de miscare. */
function readContext(payload) {
  const env = payload.env ?? {};
  const cleanEnv = defined([
    ...ENV_NUMBERS.map((key) => [key, number(env[key]) ? env[key] : undefined]),
    ...ENV_PAIRS.map((key) => [key, numbers(env[key], 2)]),
    ...ENV_FLAGS.map((key) => [key, typeof env[key] === 'boolean' ? env[key] : undefined]),
    ...ENV_LABELS.map((key) => [key, label(env[key])]),
  ]);
  const timeline = Array.isArray(payload.timeline) && payload.timeline.length <= MAX_TIMELINE
    && payload.timeline.every((row) => Array.isArray(row) && row.length === 2 && label(row[0]) && number(row[1]))
    ? payload.timeline.map(([type, t]) => [label(type), t]) : undefined;
  return defined([
    ['v', count(payload.v) ? payload.v : undefined],
    ['env', Object.keys(cleanEnv).length > 0 ? cleanEnv : undefined],
    ['timeline', timeline],
    ['motion', rows(payload.motion, 10, MAX_MOTION)],
  ]);
}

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
  return { ...attempt, ...readExtras(raw, cleanPoints.length) };
}

export default {
  id: 'ecou',
  title: 'Ecou',
  description: 'Desenezi două figuri, pe fiecare de două ori: întâi cum îți vine, apoi din memorie, cât mai fidel.',
  needsDevice: false,
  maxAttempts: 5,
  ttlMs: 3 * 60_000,

  start(ctx) {
    const left = [...SHAPES];
    const shapes = Array.from({ length: ROUNDS }, () => left.splice(randomInt(left.length), 1)[0]);
    // Punctul de start, ca fracțiune din lățimea și înălțimea pânzei.
    // Spre mijloc, ca desenul sa aiba loc in orice directie.
    const point = () => [randomInt(35, 66) / 100, randomInt(35, 66) / 100];
    const starts = [];
    while (starts.length < ROUNDS) {
      const next = point();
      // fiecare figura porneste din alt loc: cursorul trebuie dus pana acolo
      if (starts.every(([x, y]) => Math.hypot(next[0] - x, next[1] - y) >= START_GAP)) starts.push(next);
    }
    ctx.secret.challenge = { rounds: shapes.map((shape, index) => ({ shape: shape.id, start: starts[index] })) };
    ctx.secret.issuedAt = ctx.now();
    return {
      rounds: shapes.map((shape, index) => ({ shape: shape.id, prompt: shape.prompt, start: starts[index] })),
      attempts: ATTEMPTS,
    };
  },

  async submit(ctx, payload) {
    const sent = payload.attempts;
    if (!Array.isArray(sent) || sent.length !== TOTAL) {
      throw bad(`Trimite { attempts } cu ${TOTAL} desene: ${ROUNDS} figuri, fiecare de ${ATTEMPTS} ori.`);
    }
    const attempts = sent.map(readAttempt);
    const { rounds } = ctx.secret.challenge;

    // La strans date (ECOU_COLLECT=1), cine tine serverul spune cine deseneaza.
    const collecting = process.env.ECOU_COLLECT === '1';
    const record = {
      id: randomUUID(),
      kind: payload.kind === 'test' ? 'test' : (collecting && label(payload.kind)) || 'unlabeled',
      ...(collecting && label(payload.participantId) ? { participantId: label(payload.participantId) } : {}),
      device: label(payload.device, 'unknown'),
      challenge: ctx.secret.challenge,
      attempts,
      ...readContext(payload),
      // ceasul serverului: timpii spusi de pagina trebuie sa incapa aici
      elapsedMs: ctx.now() - ctx.secret.issuedAt,
      claimedMs: attempts.reduce((sum, { points }) => sum + timeOf(points.at(-1)) - timeOf(points[0]), 0),
      createdAt: new Date().toISOString(),
    };

    // Motorul Python compara doua desene ale aceleiasi figuri: primeste cate o runda.
    const analyses = await Promise.all(rounds.map(async (round, index) => {
      try {
        return await analyzeEcou({ ...record, challenge: round, attempts: attempts.slice(index * ATTEMPTS, (index + 1) * ATTEMPTS) });
      } catch (error) {
        ctx.log(new Error('Motorul Ecou nu a putut analiza traseele.', { cause: error }));
        return null;
      }
    }));

    // Un desen vazut deja in alta sesiune e o inregistrare redata, nu un om.
    const memory = (ctx.memory.replays ??= createReplayMemory());
    const matches = attempts.map((attempt) => memory.match(attempt.points));
    const replay = matches.includes('same') ? 'same' : matches.includes('near') ? 'near' : null;

    // Verdictul: regulile din ecou-verdict.js, pe toate desenele la un loc. Motorul
    // Python, cand are o referinta validata, poate doar sa retraga un "human": pentru
    // "human" trebuie sa fie de acord amandoua.
    const judged = judge({ ...record, replay });
    const doubted = judged.verdict === 'human'
      && analyses.some((analysis) => analysis?.calibrated && analysis.verdict !== 'human');
    const verdict = doubted ? 'unclear' : judged.verdict;

    await ctx.save({ ...record, replay, verdict, score: judged.score, checks: judged.checks, analyses });
    // tinut minte abia dupa salvare: un raspuns retrimis dupa o eroare nu e o redare
    for (const attempt of attempts) memory.remember(attempt.points);
    return {
      preview: {
        verdict,
        checks: judged.checks.map(({ id, label: text, state, attempt, round }) => ({ id, label: text, state, attempt, round })),
        // ce a masurat motorul Python, pe runde
        rounds: analyses.map((analysis) => analysis && {
          comparison: analysis.metrics.spatial?.memory ?? null,
          ideals: analysis.metrics.spatial?.ideals,
          speedVariability: analysis.metrics.spatial?.speed_variability,
          samplingGap: analysis.metrics.sampling_gap,
          compatibility: analysis.calibrated ? analysis.score : null,
          alignedRmse: analysis.metrics.pair?.aligned_rmse,
        }),
      },
      result: {
        verdict,
        // fara scor si fara verificari aici: raspunsul ajunge la oricine, iar ele i-ar
        // spune unui imitator ce sa repare
        details: { note: judged.respected ? 'Desenele au fost analizate.' : 'Cel puțin un desen nu seamănă cu figura cerută.' },
      },
    };
  },
};
