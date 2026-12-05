import { openProbe } from '/js/probe.js';
import { el } from '/js/ui.js';
import { analysisResult, drawingResult } from './result.js';

const probe = await openProbe('ecou');
const MIN_POINTS = 8;
const MAX_POINTS = 5000;

function startButton(label) {
  const button = el('button', { class: 'btn primary', type: 'button', text: label });
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const { challenge } = await probe.start();
      showChallenge(challenge);
    } catch (error) {
      probe.showError(error);
      button.disabled = false;
    }
  });
  return button;
}

function showChallenge({ prompt, start, attempts: count }) {
  const attempts = [];
  const status = el('p', { role: 'status' });
  const dot = el('span', { class: 'start-dot', 'aria-hidden': 'true' });
  dot.style.left = `${start[0] * 100}%`;
  dot.style.top = `${start[1] * 100}%`;
  const board = el('div', { class: 'board ecou-board', 'aria-label': 'Zona de desen Ecou' }, dot);
  probe.stage.replaceChildren(el('p', { class: 'prompt', text: prompt }), status, board);

  let readyAt = performance.now();
  let active;
  function showReady(message = attempts.length === 0 ? 'Pornește din punctul albastru.' : 'Repetă primul desen din memorie, în aceeași direcție și la aceeași mărime.') {
    status.textContent = `Desenul ${attempts.length + 1} din ${count}. ${message}`;
    readyAt = performance.now();
  }

  function record(event, type) {
    const { bounds, startedAt, points } = active;
    const t = Math.max(points.at(-1)?.t ?? 0, event.timeStamp - startedAt);
    points.push({
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
      t, type,
      pressure: event.pressure,
      width: event.width,
      height: event.height,
      tiltX: event.tiltX,
      tiltY: event.tiltY,
    });
  }

  board.addEventListener('pointerdown', (event) => {
    if (active || !event.isPrimary || event.button !== 0) return;
    const bounds = board.getBoundingClientRect();
    const marker = dot.getBoundingClientRect();
    const dx = event.clientX - (marker.left + marker.width / 2);
    const dy = event.clientY - (marker.top + marker.height / 2);
    if (Math.hypot(dx, dy) > 24) return;
    event.preventDefault();
    board.setPointerCapture(event.pointerId);
    active = {
      id: event.pointerId, bounds, startedAt: event.timeStamp, points: [],
      pointerType: event.pointerType || 'unknown',
      reactionTime: Math.max(0, event.timeStamp - readyAt),
    };
    board.classList.add('drawing');
    record(event, 'pointerdown');
  });

  board.addEventListener('pointermove', (event) => {
    if (event.pointerId !== active?.id) return;
    const samples = event.getCoalescedEvents?.();
    for (const sample of samples?.length ? samples : [event]) {
      if (active.points.length >= MAX_POINTS - 1) break;
      record(sample, 'pointermove');
    }
  });

  function cancel(event) {
    if (event.pointerId !== active?.id) return;
    active = undefined;
    board.classList.remove('drawing');
    showReady('Desenul a fost întrerupt. Încearcă din nou.');
  }
  board.addEventListener('pointercancel', cancel);
  board.addEventListener('lostpointercapture', cancel);

  board.addEventListener('pointerup', (event) => {
    if (event.pointerId !== active?.id) return;
    record(event, 'pointerup');
    const { points, pointerType, reactionTime } = active;
    active = undefined;
    board.classList.remove('drawing');
    if (points.length < MIN_POINTS || !points.some((point) => point.x !== points[0].x || point.y !== points[0].y)) {
      showReady('Am primit prea puține puncte. Încearcă din nou.');
      return;
    }
    attempts.push({ points, pointerType, reactionTime, duration: points.at(-1).t });
    if (attempts.length < count) {
      showReady();
      return;
    }
    const device = attempts.every((attempt) => attempt.pointerType === attempts[0].pointerType)
      ? attempts[0].pointerType
      : 'unknown';
    void send({ device, attempts });
  });

  showReady();
}

async function send(payload) {
  probe.stage.replaceChildren(drawingResult(payload.attempts));
  const outcome = document.querySelector('#outcome');
  outcome.hidden = false;
  outcome.replaceChildren(el('p', { role: 'status', text: 'Se calculează diferența dintre desene…' }));
  try {
    const { result, attemptsLeft, preview } = await probe.submit(payload);
    if (preview) {
      outcome.replaceChildren(analysisResult(preview, payload.attempts));
      if (!preview.comparison && result.details?.note) outcome.append(el('p', { text: result.details.note }));
      outcome.append(el('a', { class: 'btn', href: '/', text: 'Înapoi la probe' }));
    } else probe.showResult(result, attemptsLeft);
    if (attemptsLeft > 0) outcome.append(startButton('Desenează din nou'));
  } catch (error) {
    probe.showError(error);
    outcome.replaceChildren(el('p', { text: 'Nu am primit rezultatul analizei.' }), startButton('Pornește o probă nouă'));
  }
}

if (probe.attemptsLeft > 0) probe.stage.replaceChildren(startButton('Pornește proba'));
else probe.stage.replaceChildren(el('p', { text: 'Proba s-a încheiat.' }));
