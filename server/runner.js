import { combineVerdicts, VERDICTS } from '../shared/verdict.js';
import { HttpError } from './errors.js';

/**
 * Rulează probele și ține regulile comune: număr de încercări, termen-limită,
 * o singură folosire și secretul care nu pleacă de pe server.
 */
export function createRunner({ probes, devices, store, config }) {
  const { now, log } = config;
  const memories = new Map();

  function stateOf(session, probe) {
    let state = session.probes.get(probe.id);
    if (!state) {
      state = { attempts: 0, run: null, result: null };
      session.probes.set(probe.id, state);
    }
    return state;
  }

  // ce tine minte o proba de la o sesiune la alta, cat merge serverul
  function memoryOf(probe) {
    if (!memories.has(probe.id)) memories.set(probe.id, {});
    return memories.get(probe.id);
  }

  /** Ce primește o probă în `start` și `submit`. */
  function contextFor(session, probe, state, run) {
    const message = (type, payload) => ({ probe: probe.id, type, payload });
    return {
      attempt: state.attempts,
      secret: run.secret,
      now,
      brightnessPlayback: (id, completedBy) => devices.brightnessPlayback(session, id, completedBy),
      sendToDevice: (type, payload) => devices.sendToDevice(session, message(type, payload)),
      sendToPage: (type, payload) => devices.sendToPage(session, message(type, payload)),
      save: (record) => store.save(probe.id, record),
      memory: memoryOf(probe),
      log,
    };
  }

  function checkResult(probe, result) {
    if (!result || !VERDICTS.includes(result.verdict)) {
      throw new Error(`Proba „${probe.id}” a întors un verdict necunoscut.`);
    }
    const score = result.score ?? null;
    if (score !== null && !(typeof score === 'number' && score >= 0 && score <= 1)) {
      throw new Error(`Proba „${probe.id}”: scorul e un număr între 0 și 1 sau null.`);
    }
    return { verdict: result.verdict, score, details: result.details ?? {} };
  }

  async function start(session, probe) {
    const state = stateOf(session, probe);
    if (state.attempts >= probe.maxAttempts) {
      throw new HttpError(429, 'no_attempts_left', 'Nu mai ai încercări la proba asta.');
    }
    if (probe.needsDevice) {
      const device = devices.describe(session);
      if (!device?.connected) {
        throw new HttpError(409, 'device_required', 'Leagă mai întâi un dispozitiv: scanează codul QR cu telefonul.');
      }
      // conectat, dar inca nu poate reda proba: browserul nu vibreaza deloc (iPhone)
      // sau omul nu a atins inca ecranul
      if (probe.id === 'brightness' && !device.brightness) {
        throw new HttpError(409, 'device_cannot_brightness', 'Leagă helperul pornit cu npm run brightness, nu telefonul sau trackpadul.');
      }
      if (probe.id !== 'brightness' && !device.haptics) {
        throw new HttpError(
          409,
          'device_cannot_vibrate',
          'Dispozitivul legat nu poate vibra (pe iPhone, niciun browser nu poate). Leagă un telefon Android sau pornește helperul de trackpad.',
        );
      }
      if (!device.ready) {
        throw new HttpError(409, 'device_not_ready', 'Dispozitivul nu e pregătit. Pe telefon, atinge „Pregătește vibrațiile”.');
      }
      // prea multe probe la rand fara un "human": cine ghiceste asteapta tot mai mult
      const waitMs = devices.cooldownMs(session);
      if (waitMs > 0) {
        const wait = waitMs >= 90_000 ? `${Math.ceil(waitMs / 60_000)} min` : `${Math.ceil(waitMs / 1000)} s`;
        throw new HttpError(429, 'device_cooldown', `Prea multe probe nereușite pe dispozitivul acesta. Mai încearcă peste ${wait}.`);
      }
    }

    // O pornire costă o încercare, chiar dacă proba e abandonată: altfel ar putea fi
    // repornită până iese ceva convenabil.
    state.attempts += 1;
    const run = { deadline: now() + probe.ttlMs, secret: {}, busy: false };
    state.run = run;
    try {
      const challenge = await probe.start(contextFor(session, probe, state, run));
      if (probe.needsDevice) devices.runStarted(session);
      return {
        challenge: challenge ?? {},
        deadline: run.deadline,
        attemptsLeft: probe.maxAttempts - state.attempts,
      };
    } catch (error) {
      if (state.run === run) state.run = null;
      state.attempts -= 1;
      throw error;
    }
  }

  async function submit(session, probe, payload, showPreview = false) {
    const state = stateOf(session, probe);
    const run = state.run;
    if (!run) throw new HttpError(409, 'no_active_run', 'Proba nu e pornită.');
    if (now() > run.deadline) {
      state.run = null;
      throw new HttpError(410, 'expired', 'Timpul pentru proba asta a expirat.');
    }
    if (run.busy) throw new HttpError(409, 'busy', 'Răspunsul anterior încă se verifică.');

    run.busy = true;
    let outcome;
    try {
      outcome = await probe.submit(contextFor(session, probe, state, run), payload);
    } finally {
      run.busy = false;
    }
    if (state.run !== run) throw new HttpError(409, 'no_active_run', 'Proba a fost repornită între timp.');

    const attemptsLeft = probe.maxAttempts - state.attempts;
    if (outcome && outcome.next !== undefined) {
      return { done: false, challenge: outcome.next, deadline: run.deadline, attemptsLeft };
    }

    const result = { ...checkResult(probe, outcome?.result), at: now() };
    state.run = null; // secretul dispare odată cu proba: un răspuns, o singură dată
    state.result = result;
    if (probe.needsDevice && result.verdict === 'human') devices.runPassed(session);
    store
      .logResult({
        at: new Date(result.at).toISOString(),
        probe: probe.id,
        attempt: state.attempts,
        verdict: result.verdict,
        score: result.score,
      })
      .catch(log);
    devices.notifyPage(session.id);
    const response = { done: true, result, attemptsLeft };
    if (showPreview && outcome.preview) response.preview = outcome.preview;
    return response;
  }

  /** Sesiunea așa cum o vede pagina. Secretele probelor nu apar aici. */
  function describe(session) {
    const list = [...probes.values()].map((probe) => {
      const state = stateOf(session, probe);
      const active = state.run !== null && now() <= state.run.deadline;
      return {
        id: probe.id,
        title: probe.title,
        description: probe.description,
        needsDevice: Boolean(probe.needsDevice),
        status: active ? 'active' : state.result ? 'done' : 'idle',
        attemptsLeft: probe.maxAttempts - state.attempts,
        result: state.result,
      };
    });
    return {
      id: session.id,
      expiresAt: session.expiresAt,
      device: devices.describe(session),
      probes: list,
      verdict: combineVerdicts(list.filter((probe) => probe.result).map((probe) => probe.result.verdict)),
    };
  }

  return { start, submit, describe };
}
