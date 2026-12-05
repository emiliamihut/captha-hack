import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSite } from '../demo-site/server.js';
import { boot, circle } from './helpers.js';

/** Pornește site-ul de test legat de un serviciu de verificare pornit de `boot`. */
async function bootSite(t, options) {
  const site = createSite(options);
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => site.close(resolve)));
  const url = `http://127.0.0.1:${site.address().port}`;
  return {
    url,
    async post(body) {
      const response = await fetch(`${url}/api/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    },
  };
}

/** O sesiune care a trecut proba haptică, deci are verdictul „human”. */
async function humanToken(app) {
  const { id } = await app.session();
  const device = await app.device();
  await app.api('POST', `/sessions/${id}/device`, { code: device.code });
  await app.api('POST', `/sessions/${id}/probes/haptic/start`);
  const { digits } = (await device.messages.next()).payload;
  await app.api('POST', `/sessions/${id}/probes/haptic/submit`, { digits });
  return (await app.api('POST', `/sessions/${id}/token`)).body.token;
}

test('site-ul publică doar cu un token „human”, o singură dată', async (t) => {
  const app = await boot(t, { siteSecret: 'secret-de-test' });
  const site = await bootSite(t, { verifyUrl: app.url, secret: 'secret-de-test' });
  const message = { name: 'Ana', text: 'Salut din test.' };

  assert.equal((await site.post({ ...message })).body.error, 'token_required');
  assert.equal((await site.post({ name: '', text: '', token: 'x' })).body.error, 'bad_message');

  const invented = await site.post({ ...message, token: 'inventat' });
  assert.equal(invented.status, 403);
  assert.equal(invented.body.error, 'bad_token');

  const token = await humanToken(app);
  const published = await site.post({ ...message, token });
  assert.equal(published.status, 201);
  assert.equal(published.body.messages[0].text, 'Salut din test.');

  const replayed = await site.post({ ...message, token });
  assert.equal(replayed.status, 403);
  assert.equal(replayed.body.reason, 'invalid_or_used_token');

  const listed = await (await fetch(`${site.url}/api/messages`)).json();
  assert.equal(listed.messages.length, 1);
});

test('site-ul refuză un verdict care nu e „human”', async (t) => {
  const app = await boot(t);
  const site = await bootSite(t, { verifyUrl: app.url, secret: app.config.siteSecret });

  const { id } = await app.session();
  await app.api('POST', `/sessions/${id}/probes/ecou/start`);
  await app.api('POST', `/sessions/${id}/probes/ecou/submit`, { attempts: [{ points: circle() }, { points: circle() }] });
  const { token } = (await app.api('POST', `/sessions/${id}/token`)).body;

  const refused = await site.post({ name: 'Bot', text: 'Reclamă.', token });
  assert.equal(refused.status, 403);
  assert.equal(refused.body.error, 'not_human');
  assert.equal(refused.body.verdict, 'unclear');
});

test('site-ul nu publică dacă secretul lui e greșit sau serviciul nu răspunde', async (t) => {
  const app = await boot(t, { siteSecret: 'cel-bun' });
  const token = await humanToken(app);

  const wrongSecret = await bootSite(t, { verifyUrl: app.url, secret: 'cel-gresit' });
  const refused = await wrongSecret.post({ name: 'Ana', text: 'Salut.', token });
  assert.equal(refused.status, 502);
  assert.equal(refused.body.error, 'verify_refused');

  const noService = await bootSite(t, { verifyUrl: 'http://127.0.0.1:9', secret: 'cel-bun' });
  const unreachable = await noService.post({ name: 'Ana', text: 'Salut.', token });
  assert.equal(unreachable.status, 502);
  assert.equal(unreachable.body.error, 'verify_unreachable');

  const config = await (await fetch(`${wrongSecret.url}/api/config`)).json();
  assert.equal(config.verifyUrl, `http://127.0.0.1:${new URL(app.url).port}`);
});
