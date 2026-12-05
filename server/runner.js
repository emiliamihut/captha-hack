import { combineVerdicts, VERDICTS } from '../shared/verdict.js';
import { HttpError } from './errors.js';

/**
 * Rulează probele și ține regulile comune: număr de încercări, termen-limită,
 * o singură folosire și secretul care nu pleacă de pe server.
 */
export function createRunner({ probes, devices, store, config }) {
  const { now, log } = config;

  function stateOf(session, probe) {
    let state = session.probes.get(probe.id);
    if (!state) {
      state = { attempts: 0, run: null, result: null };
      session.probes.set(probe.id, state);
    }
    return state;
  }

  /** Ce primește o probă în `start` și `submit`. */
  function contextFor(session, probe, state, run) {
    const message = (type, payload) => ({ probe: probe.id, type, payload });
    return {
      attempt: state.attempts,
      secret: run.secret,
      sendToDevice: (type, payload) => devices.sendToDevice(session, message(type, payload)),
      sendToPage: (type, payload) => devices.sendToPage(session, message(type, payload)),
      save: (record) => store.save(probe.id, record),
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
    if (probe.needsDevice && !devices.isReady(session)) {
      throw new HttpError(409, 'device_required', 'Leagă mai întâi un dispozitiv, din pagina principală.');
    }

    // O pornire costă o încercare, chiar dacă proba e abandonată: altfel ar putea fi
    // repornită până iese ceva convenabil.
    state.attempts += 1;
    const run = { deadline: now() + probe.ttlMs, secret: {}, busy: false };
    state.run = run;
    try {
      const challenge = await probe.start(contextFor(session, probe, state, run));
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
