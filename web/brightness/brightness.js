import { openProbe } from '/js/probe.js';
import { el } from '/js/ui.js';
import { MAX_DIGIT, OBSERVE_MS } from '/shared/brightness.js';

const probe = await openProbe('brightness');
const panel = document.querySelector('#device-panel');
panel.hidden = true;
let step = null;
let starting = false;
let leaseId = null, leaseTimer = null, navigationEpoch = 0;
function control(id, action) {
  const sid = sessionStorage.getItem('esti-uman.session');
  if (!sid || !id) return;
  return fetch(`/api/sessions/${encodeURIComponent(sid)}/probes/brightness/control`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, action }), keepalive: action === 'cancel',
  }).catch(() => {});
}
function stopLease() {
  clearInterval(leaseTimer);
  leaseTimer = null;
  const id = leaseId;
  leaseId = null;
  if (id) control(id, 'cancel');
}
function startLease(id) {
  leaseId = id;
  control(id, 'lease');
  leaseTimer = setInterval(() => { if (!document.hidden && leaseId === id) control(id, 'lease'); }, 750);
}
function leave() {
  navigationEpoch++;
  startScreen('Reia proba');
}
window.addEventListener('pagehide', leave);
document.addEventListener('visibilitychange', () => { if (document.hidden && (step || starting)) leave(); });
function clear() {
  stopLease();
  clearTimeout(step?.unlockTimer);
  clearTimeout(step?.expiryTimer);
  step = null;
  panel.hidden = false;
}
function startScreen(label = 'Pornește verificarea') {
  clear();
  const start = el('button', { type: 'button', class: 'btn primary', text: label, onclick: begin });
  probe.stage.replaceChildren(
    el('p', { class: 'prompt', text: 'Numără scăderile de luminozitate ale ecranului.' }),
    el('p', { class: 'muted', text: `Numără scăderile de luminozitate, între 1 și ${MAX_DIGIT}. După ${OBSERVE_MS / 1000} secunde poți alege răspunsul.` }),
    el('p', { class: 'notice', text: 'Dacă ești sensibil(ă) la schimbări de lumină sau ai epilepsie fotosensibilă, alege Ecou. Poți opri secvența și prin schimbarea tabului. Poți renunța în orice moment. Setează luminozitatea la cel puțin 40%.' }),
    start,
  );
}
async function begin() {
  if (starting) return;
  starting = true;
  const epoch = navigationEpoch;
  try {
    const { challenge } = await probe.start();
    if (epoch !== navigationEpoch || document.hidden) { control(challenge.playId, 'cancel'); return; }
    showStep(challenge);
  }
  catch (error) {
    if (['brightness_local_unavailable', 'device_required', 'device_cannot_brightness', 'device_not_ready'].includes(error.code)) {
      probe.showError(new Error('Helperul de luminozitate nu este conectat. Pornește aplicația cu npm run dev pe calculatorul pe care desfășori proba, apoi verifică mesajele din terminal.'));
    } else probe.showError(error);
  }
  finally { starting = false; }
}
function showStep({ maxDigit, observeMs, windowMs, playId }) {
  clear();
  startLease(playId);
  panel.hidden = true;
  const prompt = el('p', { class: 'prompt', text: 'Privește ecranul. Numără scăderile de luminozitate.' });
  const stop = el('button', { class: 'btn', type: 'button', text: 'Oprește', onclick: () => startScreen('Reia proba') });
  const keys = Array.from({ length: maxDigit }, (_, i) => {
    const b = el('button', { class: 'btn key', type: 'button', text: String(i + 1), onclick: () => answer(i + 1) });
    b.disabled = true;
    return b;
  });
  // The question and numeric controls do not exist in the DOM during playback.
  probe.stage.replaceChildren(
    el('p', { class: 'muted small', text: '01 / Observare' }), prompt,
    el('div', { class: 'timebar', 'aria-hidden': 'true' }, el('span', { style: `animation-duration: ${observeMs}ms` })),
    stop,
  );
  const current = { keys, busy: false, unlocked: false };
  step = current;
  async function reveal() {
    if (step !== current || document.hidden) return;
    try {
      const sid = sessionStorage.getItem('esti-uman.session');
      const response = await fetch(`/api/sessions/${encodeURIComponent(sid)}/probes/brightness/status?id=${encodeURIComponent(playId)}`, {cache:'no-store'});
      if (!response.ok) throw new Error('Nu pot verifica starea helperului.');
      const {state} = await response.json();
      if (step !== current || document.hidden) return;
      if (state === 'observing') { current.unlockTimer = setTimeout(reveal, 250); return; }
      if (state !== 'ready') throw new Error('Secvența nu a fost confirmată în intervalul stabilit. Reia proba.');
      current.unlocked = true;
      keys.forEach(b => { b.disabled = false; });
      probe.stage.replaceChildren(
        el('p', { class: 'muted small', text: '02 / Răspuns' }),
        el('p', { class: 'prompt', text: 'Câte impulsuri ai observat?' }),
        el('div', { class: 'keys' }, keys), stop,
      );
    } catch (error) {
      if (step !== current) return;
      startScreen('Reia proba');
      probe.showError(error);
    }
  }
  current.unlockTimer = setTimeout(reveal, observeMs);
  current.expiryTimer = setTimeout(() => startScreen('Timp expirat. Reia proba'), windowMs);
}
async function answer(digit) {
  const current = step;
  if (!current || current.busy || !current.unlocked) return;
  current.busy = true;
  current.keys.forEach((b) => { b.disabled = true; });
  try {
    let reply;

    while (step === current) {
      try {
        reply = await probe.submit({ digit });
        break;
      } catch (error) {
        if (error.code !== 'brightness_wait') throw error;

        const prompt = probe.stage.querySelector('.prompt');
        if (prompt) {
          prompt.textContent = 'Verificăm răspunsul...';
        }

        await new Promise(resolve => setTimeout(resolve, 600));
      }
    }

    if (step !== current || !reply) return;
    if (step !== current) return;
    if (!reply.done) return showStep(reply.challenge);
    startScreen('Reia proba');
    probe.showResult(reply.result, reply.attemptsLeft);
    if (reply.result.verdict === 'human' || reply.attemptsLeft === 0) probe.stage.replaceChildren(el('p', { text: 'Secvența s-a încheiat.' }));
  } catch (error) {
    probe.showError(error);
    if (step !== current) return;
    if (error.code === 'brightness_wait' || error.status === 0 || error.status === 400) {
      current.busy = false; current.keys.forEach((b) => { b.disabled = false; });
    } else startScreen('Reia proba');
  }
}
document.addEventListener('keydown', (event) => {
  if (!step?.unlocked || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  const digit = Number(event.key);
  if (Number.isInteger(digit) && digit >= 1 && digit <= step.keys.length) { event.preventDefault(); answer(digit); }
});
startScreen();
