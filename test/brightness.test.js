import assert from 'node:assert/strict';
import test from 'node:test';
import { boot } from './helpers.js';
import { CODE_LENGTH, MAX_DIGIT, OBSERVE_MS } from '../shared/brightness.js';

test('brightness: wrong device rejected; encrypted playback, fixed observation and complete code', async (t) => {
  let now = Date.now();
  const app = await boot(t, { now: () => now });
  const ordinary = await app.device();
  const sid = (await app.session()).id;
  const route = `/sessions/${sid}`;
  assert.equal((await app.api('POST', `${route}/device`, { code: ordinary.code })).status, 200);
  assert.equal((await app.api('POST', `${route}/probes/brightness/start`)).body.error, 'device_cannot_brightness');
  await app.api('DELETE', `${route}/device`);
  const device = await app.device({ brightness: true, haptics: false });
  assert.equal((await app.api('POST', `${route}/device`, { code: device.code })).status, 200);
  const start = await app.api('POST', `${route}/probes/brightness/start`);
  assert.equal(start.status, 200);
  assert.equal(start.body.challenge.observeMs, OBSERVE_MS); assert.equal(start.body.challenge.length, 1);
  assert.equal(start.body.challenge.maxDigit, MAX_DIGIT);
  assert.equal('digit' in start.body.challenge, false);
  for (let i = 0; i < CODE_LENGTH; i++) {
    const msg = await device.messages.next();
    const frame = await device.frames.next();
    assert.equal(msg.probe, 'brightness');
    assert.deepEqual(Object.keys(frame).sort(), ['data','n']);
    const { digit, id } = msg.payload;
    const submit = (digit) => app.api('POST', `${route}/probes/brightness/submit`, { digit });
    assert.equal((await submit(digit)).body.error, 'brightness_wait');
    device.socket.emit('device:brightness-complete', { id, ok: true });
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal((await submit(digit)).body.error, 'brightness_wait');
    now += OBSERVE_MS + 100;
    // Socket event and HTTP request travel on different connections; wait until ack is processed.
    let answer;
    for (let attempt = 0; attempt < 20; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      answer = await submit(digit);
      if (answer.status !== 409) break;
    }
    assert.equal(answer.status, 200);
    if (i < CODE_LENGTH - 1) assert.equal(answer.body.done, false);
    else assert.equal(answer.body.result.verdict, 'human');
  }
});

test('brightness: failed playback cannot yield a human result', async (t) => {
  let now = Date.now();
  const app = await boot(t, { now: () => now });
  const sid = (await app.session()).id;
  const route = `/sessions/${sid}`;
  const device = await app.device({ brightness: true, haptics: false });
  assert.equal((await app.api('POST', `${route}/device`, { code: device.code })).status, 200);
  assert.equal((await app.api('POST', `${route}/probes/brightness/start`)).status, 200);
  const { payload } = await device.messages.next();
  device.socket.emit('device:brightness-complete', { id: payload.id, ok: false });
  now += OBSERVE_MS + 100;
  let answer;
  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    answer = await app.api('POST', `${route}/probes/brightness/submit`, { digit: payload.digit });
    if (answer.status !== 409) break;
  }
  assert.equal(answer.status, 200);
  assert.equal(answer.body.result.verdict, 'unclear');
});
