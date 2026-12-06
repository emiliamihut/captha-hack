import assert from 'node:assert/strict';
import test from 'node:test';
import { makeSchedule } from '../helpers/brightness/schedule.js';
import { OBSERVE_MS, MAX_DIGIT, GAP_MS, PULSE_MS, PLAYBACK_ACK_MS } from '../shared/brightness.js';
import { boot } from './helpers.js';

test('random local schedule: correct count, fixed total, safe minimum scheduled gap', () => {
  assert.equal(OBSERVE_MS, 7000);
  assert.equal(MAX_DIGIT, 9);
  assert.ok(2 * (GAP_MS + PULSE_MS) > 1000);
  const ends = new Set(), patterns = new Set();
  for (let digit=1; digit<=MAX_DIGIT; digit++) for(let trial=0; trial<80; trial++) {
    const {slots,end,minGap} = makeSchedule(digit);
    ends.add(end); patterns.add(JSON.stringify(slots));
    assert.equal(slots.filter(s=>s.active).length,digit);
    assert.ok(end < PLAYBACK_ACK_MS);
    assert.equal(minGap,GAP_MS);
    for (let i=1;i<slots.length;i++) assert.ok(slots[i].start-slots[i-1].start-slots[i-1].duration >= GAP_MS);
  }
  assert.equal(ends.size,1); assert.ok(patterns.size>1);
});

test('status hides early completion and rejects late completion', async t => {
  let now=Date.now();
  const app=await boot(t,{now:()=>now});
  const sid=(await app.session()).id;
  const base=`/sessions/${sid}/probes/brightness`;
  const device=await app.device({brightness:true,haptics:false});
  await app.api('POST',`/sessions/${sid}/device`,{code:device.code});
  const {body}=await app.api('POST',`${base}/start`);
  const {payload}=await device.messages.next();
  const state=()=>app.api('GET',`${base}/status?id=${payload.id}`);
  assert.deepEqual((await state()).body,{state:'observing'});
  device.socket.emit('device:brightness-complete',{id:payload.id,ok:true});
  await new Promise(resolve=>setTimeout(resolve,50));
  assert.deepEqual((await state()).body,{state:'observing'});
  now+=OBSERVE_MS;
  assert.deepEqual((await state()).body,{state:'ready'});
  const answer=await app.api('POST',`${base}/submit`,{digit:payload.digit});
  assert.equal(answer.body.result.verdict,'human');
  await app.api('POST',`${base}/start`);
  const next=(await device.messages.next()).payload;
  now+=OBSERVE_MS+1;
  assert.deepEqual((await app.api('GET',`${base}/status?id=${next.id}`)).body,{state:'failed'});
  device.socket.emit('device:brightness-complete',{id:next.id,ok:true});
  await new Promise(resolve=>setTimeout(resolve,50));
  assert.deepEqual((await app.api('GET',`${base}/status?id=${next.id}`)).body,{state:'failed'});
  assert.notEqual((await app.api('POST',`${base}/submit`,{digit:next.digit})).body.result.verdict,'human');
});
