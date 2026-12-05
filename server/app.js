import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import { loadConfig } from './config.js';
import { createDevices } from './devices.js';
import { createEnrollment } from './enrollment.js';
import { HttpError } from './errors.js';
import { probes as defaultProbes } from './probes/index.js';
import { createRoutes } from './routes.js';
import { createRunner } from './runner.js';
import { createSessions } from './sessions.js';
import { createStore } from './store.js';
import { createTokens } from './tokens.js';

/**
 * Construiește serviciul de verificare fără să îl pornească.
 * `overrides` schimbă setările (și lista de probe) în teste.
 */
export function createApp(overrides = {}) {
  const config = loadConfig(overrides);
  const probes = config.probes ?? defaultProbes;

  const app = express();
  const server = createServer(app);
  // Prin socket trec doar mesaje mici; datele mari (traseele) vin prin HTTP.
  const io = new Server(server, { maxHttpBufferSize: 64 * 1024 });

  const sessions = createSessions(config);
  const enrollment = createEnrollment(config);
  config.deviceKey = enrollment.key; // cea din mediu sau cea facuta acum
  const devices = createDevices({ io, sessions, enrollment, config });
  const store = createStore(config.dataDir);
  const tokens = createTokens(config);
  const runner = createRunner({ probes, devices, store, config });

  app.disable('x-powered-by');
  app.use((request, response, next) => {
    response.set('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', createRoutes({ config, probes, sessions, devices, runner, tokens }));
  // aplicatia helper pentru Mac (helpers/trackpad/app), daca a fost construita
  app.get('/download/helper-mac.zip', (request, response) => {
    if (!existsSync(config.helperAppFile)) {
      response.status(404).type('text/plain').send('Aplicația helper nu e construită pe acest server (npm run app).');
      return;
    }
    // cu `root`: altfel express refuza orice cale care trece printr-un dosar cu punct (.cache)
    response.download(path.basename(config.helperAppFile), 'EstiUman-Helper-mac.zip', {
      root: path.dirname(config.helperAppFile),
    });
  });
  app.use('/shared', express.static(config.sharedDir));
  app.use(express.static(config.webDir));
  app.use((request, response) => {
    response.status(404).type('text/plain').send('Pagina nu există.');
  });

  // Express recunoaște tratarea erorilor după cei patru parametri, deci `next` rămâne în listă.
  app.use((error, request, response, next) => {
    if (error instanceof HttpError) {
      response.status(error.status).json({ error: error.code, message: error.message });
      return;
    }
    if (error.status >= 400 && error.status < 500) {
      // JSON stricat sau corp prea mare
      response.status(error.status).json({ error: 'bad_request', message: 'Cererea nu a putut fi citită.' });
      return;
    }
    config.log(error);
    response.status(500).json({ error: 'server_error', message: 'Eroare de server.' });
  });

  const sweeper = setInterval(sessions.sweep, 60_000);
  sweeper.unref();

  function close() {
    clearInterval(sweeper);
    return new Promise((resolve) => {
      io.close(() => resolve());
    });
  }

  return { app, server, io, config, enrollment, close };
}
