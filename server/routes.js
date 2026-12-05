import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { lanAddresses } from './config.js';
import { HttpError } from './errors.js';

/** Cel mult `perMinute` chemări pe minut pentru fiecare cheie. */
function createLimiter(perMinute, now) {
  let windowStart = now();
  const counts = new Map();
  return (key) => {
    if (now() - windowStart >= 60_000) {
      counts.clear();
      windowStart = now();
    }
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    return count <= perMinute;
  };
}

function isLocalDemo(request) {
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress);
  return local && process.env.NODE_ENV !== 'production';
}

function sameSecret(given, expected) {
  const digest = (text) => createHash('sha256').update(text).digest();
  return typeof given === 'string' && timingSafeEqual(digest(given), digest(expected));
}

export function createRoutes({ config, probes, sessions, devices, runner, tokens }) {
  const router = Router();
  const allowSession = createLimiter(config.sessionsPerMinute, config.now);

  function sessionOf(request) {
    const session = sessions.get(request.params.sid);
    if (!session) throw new HttpError(404, 'session_not_found', 'Sesiunea nu există sau a expirat.');
    return session;
  }

  function probeOf(request) {
    const probe = probes.get(request.params.probe);
    if (!probe) throw new HttpError(404, 'probe_not_found', 'Proba nu există.');
    return probe;
  }

  /** Adresa la care pagina are voie să se întoarcă după verificare. */
  function allowedReturn(raw) {
    let url = null;
    try {
      url = new URL(raw);
    } catch {
      // rămâne null
    }
    if (!url || !config.returnOrigins.includes(url.origin)) {
      throw new HttpError(400, 'return_not_allowed', 'Adresa de întoarcere nu e pe lista serverului (RETURN_ORIGINS).');
    }
    return url;
  }

  router.use((request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/info', (request, response) => {
    const port = request.socket.localPort;
    response.json({ lanUrls: lanAddresses().map((address) => `http://${address}:${port}`) });
  });

  // ── Sesiuni ────────────────────────────────────────────────────────────────

  router.post('/sessions', (request, response) => {
    if (!allowSession(request.ip)) {
      throw new HttpError(429, 'too_many_sessions', 'Prea multe sesiuni într-un minut. Încearcă puțin mai târziu.');
    }
    const session = sessions.create();
    // Browserul care avea deja un dispozitiv legat îl păstrează în sesiunea nouă.
    const previous = sessions.get(request.body?.previous);
    if (previous) devices.transfer(previous, session);
    response.status(201).json(runner.describe(session));
  });

  router.get('/sessions/:sid', (request, response) => {
    response.json(runner.describe(sessionOf(request)));
  });

  router.post('/sessions/:sid/probes/ecou/refresh', (request, response) => {
    const session = sessionOf(request);
    if (isLocalDemo(request)) {
      const state = session.probes.get('ecou');
      if (state) state.run = null; // O analiză deja pornită nu mai poate actualiza runda nouă.
      session.probes.delete('ecou');
    }
    response.json(runner.describe(session));
  });

  router.post('/sessions/:sid/device', (request, response) => {
    const session = sessionOf(request);
    devices.pair(session, request.body?.code);
    response.json(runner.describe(session));
  });

  // ── Probe ──────────────────────────────────────────────────────────────────

  router.post('/sessions/:sid/probes/:probe/start', async (request, response) => {
    response.json(await runner.start(sessionOf(request), probeOf(request)));
  });

  router.post('/sessions/:sid/probes/:probe/submit', async (request, response) => {
    const showPreview = isLocalDemo(request);
    response.json(await runner.submit(sessionOf(request), probeOf(request), request.body ?? {}, showPreview));
  });

  // ── Pentru site-urile care folosesc verificarea ────────────────────────────

  // Pagina cere un token după ce are un verdict și îl duce site-ului.
  router.post('/sessions/:sid/token', (request, response) => {
    const session = sessionOf(request);
    const view = runner.describe(session);
    if (view.verdict === 'pending') throw new HttpError(409, 'no_verdict', 'Termină mai întâi cel puțin o probă.');
    if (session.tokenIssued) {
      throw new HttpError(409, 'token_already_issued', 'Sesiunea a dat deja un token. Pornește o sesiune nouă.');
    }
    const returnUrl = request.body?.returnUrl;
    const target = returnUrl === undefined ? null : allowedReturn(returnUrl);

    session.tokenIssued = true;
    const { token, expiresAt } = tokens.issue({
      verdict: view.verdict,
      probes: Object.fromEntries(view.probes.map((probe) => [probe.id, probe.result?.verdict ?? null])),
    });
    target?.searchParams.set('token', token);
    response.status(201).json({ token, expiresAt, redirect: target?.href ?? null });
  });

  // Serverul site-ului întreabă aici ce înseamnă tokenul. Răspunsul e valabil o singură dată.
  router.post('/siteverify', (request, response) => {
    if (!sameSecret(request.body?.secret, config.siteSecret)) {
      throw new HttpError(401, 'bad_secret', 'Secretul site-ului e greșit.');
    }
    response.json(tokens.redeem(request.body?.token));
  });

  router.use(() => {
    throw new HttpError(404, 'not_found', 'Ruta nu există.');
  });

  return router;
}
