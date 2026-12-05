import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { Router } from 'express';
import { lanAddresses } from './config.js';
import { HttpError } from './errors.js';
import { qrSvg } from './qr.js';
import { OBSERVE_MS, WINDOW_MS } from '../shared/brightness.js';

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
  const allowPair = createLimiter(config.pairsPerMinute, config.now);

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
    response.json({
      lanUrls: lanAddresses().map((address) => `http://${address}:${port}`),
      helperApp: existsSync(config.helperAppFile), // pagina arata descarcarea doar daca are ce da
    });
  });

  // QR doar pentru pagina de dispozitiv a acestui server, eventual cu tokenul de legare,
  // ca sa nu devina un generator de QR pentru orice.
  router.get('/qr', (request, response) => {
    const raw = request.query.url;
    const url = typeof raw === 'string' && raw.length <= 300 && URL.canParse(raw) ? new URL(raw) : null;
    const port = request.socket.localPort;
    const hosts = [request.headers.host, ...lanAddresses().map((address) => `${address}:${port}`)];
    const ok =
      url !== null &&
      ['http:', 'https:'].includes(url.protocol) &&
      hosts.includes(url.host) &&
      !url.username &&
      !url.password &&
      url.pathname === '/device/' &&
      url.search === '' &&
      /^(#pair=[\w-]{16,64})?$/.test(url.hash);
    if (!ok) throw new HttpError(400, 'bad_url', 'Codul QR se face doar pentru pagina de dispozitiv a acestui server.');
    response.type('image/svg+xml').send(qrSvg(url.href));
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
    // codul are doar patru caractere: fara limita, ar putea fi ghicit din multe sesiuni
    if (!allowPair(request.ip)) {
      throw new HttpError(429, 'too_many_pair_tries', 'Prea multe coduri încercate. Încearcă puțin mai târziu.');
    }
    devices.pair(session, request.body?.code);
    response.json(runner.describe(session));
  });

  // link de legare pentru QR: telefonul care il deschide se leaga direct, fara cod
  router.post('/sessions/:sid/pair-link', (request, response) => {
    response.status(201).json(devices.pairLink(sessionOf(request)));
  });

  // pagina renunta la dispozitiv, de exemplu ca sa lege telefonul in locul altuia
  router.delete('/sessions/:sid/device', (request, response) => {
    const session = sessionOf(request);
    devices.release(session);
    response.json(runner.describe(session));
  });

  // ── Probe ──────────────────────────────────────────────────────────────────

  router.post('/sessions/:sid/probes/:probe/start', async (request, response) => {
    const session = sessionOf(request);
    const probe = probeOf(request);
    // Local demo only. Never let a remote page operate this computer's display.
    const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(request.get('host') ?? '');
    const origin = request.get('origin');
    const sameOrigin = !origin || origin === `${request.protocol}://${request.get('host')}`;
    if (probe.id === 'brightness' && process.env.BRIGHTNESS_LOCAL_TOKEN) {
      if (!isLocalDemo(request) || !localHost || !sameOrigin || ['cross-site', 'same-site'].includes(request.get('sec-fetch-site'))) {
        throw new HttpError(403, 'brightness_local_only', 'Deschide verificarea prin lumină pe http://localhost, pe calculatorul care rulează helperul.');
      }
      devices.autoPairBrightness(session);
    }
    response.json(await runner.start(session, probe));
  });

  // The page renews a short hardware lease; leaving invalidates only this run.
  // The page cannot learn whether the helper finished before the fixed release time.
  router.get('/sessions/:sid/probes/brightness/status', (request, response) => {
    const session = sessionOf(request);
    const run = session.probes.get('brightness')?.run;
    response.set('Cache-Control', 'no-store');
    if (!run || run.secret.playId !== request.query.id) return response.json({state:'failed'});
    const release = run.secret.started + OBSERVE_MS;
    const now = config.now();
    if (now < release) return response.json({state:'observing'});
    if (now > run.secret.started + WINDOW_MS) return response.json({state:'failed'});
    const playback = devices.brightnessPlayback(session, run.secret.playId, release);
    return response.json({state:playback === 'ok' ? 'ready' : 'failed'});
  });

  router.post('/sessions/:sid/probes/brightness/control', (request, response) => {
    const origin = request.get('origin');
    if ((origin && origin !== `${request.protocol}://${request.get('host')}`) || request.get('sec-fetch-site') === 'cross-site') {
      throw new HttpError(403, 'brightness_origin', 'Origine nepermisa.');
    }
    const session = sessionOf(request);
    const state = session.probes.get('brightness');
    const run = state?.run;
    const { id, action } = request.body ?? {};
    if (!['lease', 'cancel'].includes(action) || typeof id !== 'string') throw new HttpError(400, 'bad_payload', 'Comanda invalida.');
    if (run?.secret?.playId === id) {
      if (devices.brightnessPlayback(session, id) === 'pending') {
        devices.sendToDevice(session, { probe: 'brightness', type: action, payload: { id } });
      }
      if (action === 'cancel') state.run = null;
    }
    response.sendStatus(204);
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
