import { createServer } from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import { DEMO_SITE_PORT, DEV_SITE_SECRET } from '../server/config.js';

// Site de test: o carte de oaspeți în care poate scrie doar cine a trecut de verificare.
//
// Joacă rolul unui site oarecare care folosește serviciul. E un server separat, cu API-ul
// lui, și nu decide nimic singur: pentru fiecare mesaj întreabă serviciul de verificare
// ce înseamnă tokenul primit de la browser.

const publicDir = fileURLToPath(new URL('./public', import.meta.url));

const clean = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export function createSite({
  // Unde ajunge serverul acesta la serviciul de verificare.
  verifyUrl = process.env.VERIFY_URL ?? 'http://localhost:3000',
  // Unde ajunge browserul la serviciu. Implicit: aceeași gazdă ca site-ul, portul serviciului.
  verifyPublicUrl = process.env.VERIFY_PUBLIC_URL,
  secret = process.env.SITE_SECRET ?? DEV_SITE_SECRET,
} = {}) {
  const messages = [];
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/config', (request, response) => {
    const port = new URL(verifyUrl).port;
    response.json({ verifyUrl: verifyPublicUrl ?? `http://${request.hostname}${port ? `:${port}` : ''}` });
  });

  app.get('/api/messages', (request, response) => {
    response.json({ messages });
  });

  app.post('/api/messages', async (request, response) => {
    const name = clean(request.body?.name, 40);
    const text = clean(request.body?.text, 280);
    const token = request.body?.token;
    if (!name || !text) {
      response.status(400).json({ error: 'bad_message', message: 'Scrie un nume și un mesaj.' });
      return;
    }
    if (typeof token !== 'string' || !token) {
      response.status(400).json({ error: 'token_required', message: 'Lipsește tokenul de verificare.' });
      return;
    }

    let check;
    let answer;
    try {
      check = await fetch(`${verifyUrl}/api/siteverify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret, token }),
        signal: AbortSignal.timeout(5000),
      });
      answer = await check.json();
    } catch {
      response.status(502).json({ error: 'verify_unreachable', message: 'Serviciul de verificare nu răspunde.' });
      return;
    }
    if (!check.ok) {
      response.status(502).json({ error: 'verify_refused', message: `Serviciul de verificare a refuzat cererea (${answer.error}).` });
      return;
    }
    if (!answer.success) {
      response.status(403).json({ error: 'bad_token', reason: answer.error, message: 'Tokenul nu e valid sau a fost deja folosit.' });
      return;
    }
    // Regula acestui site: publică doar dacă verdictul sesiunii e „human”.
    if (answer.verdict !== 'human') {
      response.status(403).json({ error: 'not_human', verdict: answer.verdict, message: 'Verificarea nu a confirmat un om.' });
      return;
    }

    messages.unshift({ name, text, at: new Date().toISOString() });
    messages.length = Math.min(messages.length, 50);
    response.status(201).json({ messages });
  });

  app.use(express.static(publicDir));

  return createServer(app);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.SITE_PORT) || DEMO_SITE_PORT;
  createSite().listen(port, () => {
    console.log(`Site-ul de test a pornit: http://localhost:${port}`);
  });
}
