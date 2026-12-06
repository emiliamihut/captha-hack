import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSite } from '../demo-site/server.js';
import { boot, computed, passHaptic } from './helpers.js';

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
async function humanToken(app, clock) {
  const { id } = await app.session();
  const device = await app.device();
  await app.api('POST', `/sessions/${id}/device`, { code: device.code });
  await passHaptic(app, id, device, clock);
  return (await app.api('POST', `/sessions/${id}/token`)).body.token;
}

test('site-ul publică doar cu un token „human”, o singură dată', async (t) => {
  const clock = { time: Date.now() }; // proba haptica cere timp: il dam pe un ceas fals
  const app = await boot(t, { siteSecret: 'secret-de-test', now: () => clock.time });
  const site = await bootSite(t, { verifyUrl: app.url, secret: 'secret-de-test' });
  const message = { name: 'Ana', text: 'Salut din test.' };

  assert.equal((await site.post({ ...message })).body.error, 'token_required');
  assert.equal((await site.post({ name: '', text: '', token: 'x' })).body.error, 'bad_message');

  const invented = await site.post({ ...message, token: 'inventat' });
  assert.equal(invented.status, 403);
  assert.equal(invented.body.error, 'bad_token');

  const token = await humanToken(app, clock);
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
  const clock = { time: Date.now() };
  const app = await boot(t, { now: () => clock.time });
  const site = await bootSite(t, { verifyUrl: app.url, secret: app.config.siteSecret });

  const { id } = await app.session();
  await app.api('POST', `/sessions/${id}/probes/ecou/start`);
  clock.time += 5000; // cât i-a luat omului să deseneze
  await app.api('POST', `/sessions/${id}/probes/ecou/submit`, { attempts: computed() });
  const { token } = (await app.api('POST', `/sessions/${id}/token`)).body;

  const refused = await site.post({ name: 'Bot', text: 'Reclamă.', token });
  assert.equal(refused.status, 403);
  assert.equal(refused.body.error, 'not_human');
  assert.equal(refused.body.verdict, 'bot');
});

test('site-ul nu publică dacă secretul lui e greșit sau serviciul nu răspunde', async (t) => {
  const clock = { time: Date.now() };
  const app = await boot(t, { siteSecret: 'cel-bun', now: () => clock.time });
  const token = await humanToken(app, clock);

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
