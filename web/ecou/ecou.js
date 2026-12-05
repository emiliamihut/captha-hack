
import { openProbe } from '/js/probe.js';
import { el } from '/js/ui.js';

import { SHAPE_NAMES, drawGuide } from './shapes.js';
import { captureDrawing } from './capture.js';

const probe = await openProbe('ecou');

let challenge = null;
let attempts = [];

let cleanupCapture = null;
let guideObserver = null;

let starting = false;
let sending = false;

// Culorile celor doua trasee.
const COLORS = ['#1D4ED8', '#DB2777'];

// Elimina evenimentele desenului anterior.
function cleanup() {

  if (cleanupCapture) {
    cleanupCapture();
    cleanupCapture = null;
  }

  if (guideObserver) {
    guideObserver.disconnect();
    guideObserver = null;
  }
}

// ── Ecranul initial ─────────────────────────

function showStart(label = 'Pornește verificarea') {

  cleanup();

  probe.stage.replaceChildren(

    el('h3', {
      class: 'result-title',
      text: 'Două desene. O singură provocare.'
    }),

    el('p', {
      text: 'Vei primi o figură pe care trebuie să o desenezi de două ori, fără să vezi cursorul sau traseul.'
    }),

    el('p', {
      class: 'muted',
      text: 'Poți folosi mouse-ul, touchpadul, ecranul tactil sau un stylus.'
    }),

    el('button', {
      class: 'btn primary',
      type: 'button',
      text: label,
      onclick: begin
    })
  );
}

// ── Pornirea probei ────────────────────────

async function begin() {

  if (starting || sending) return;

  starting = true;

  try {

    cleanup();

    probe.stage.replaceChildren(
      el('p', { text: 'Se pregătește provocarea...' })
    );

    const response = await probe.start();

    challenge = response.challenge;
    attempts = [];

    showChallenge();

  } catch (error) {

    probe.showError(error);
    showStart('Încearcă din nou');

  } finally {
    starting = false;
  }
}

// ── Bara de progres ────────────────────────

function createProgress(current, total) {

  const progress = el('div', {
    class: 'progress'
  });

  for (let i = 0; i < total; i++) {

    const step = el('div', {
      class: i <= current
        ? 'progress-step active'
        : 'progress-step'
    });

    progress.append(step);
  }

  return progress;
}

// ── Interfata de desenare ──────────────────

function showChallenge() {

  cleanup();

  const { shape, prompt, start } = challenge;
  const total = challenge.attempts;

  const current = attempts.length;

  // Canvas-ul capteaza pointerul.
  const canvas = el('canvas', {
    class: 'draw-canvas',
    'aria-label': 'Suprafață de desenare Ecou'
  });

  // SVG-ul afiseaza figura de referinta.
  const guide = document.createElementNS(
    'http://www.w3.org/2000/svg',
    'svg'
  );

  guide.setAttribute('class', 'shape-guide');
  guide.setAttribute('aria-hidden', 'true');

  // Punctul primit de la server.
  const dot = el('span', {
    class: 'start-dot',
    'aria-hidden': 'true'
  });

  dot.style.left = `${start[0] * 100}%`;
  dot.style.top = `${start[1] * 100}%`;

  const board = el(
    'div',
    { class: 'board' },
    canvas,
    guide,
    dot
  );

  const instructions = el('p', {
    class: 'instructions',
    text: 'Pornește din punctul turcoaz și menține apăsat până termini figura.'
  });

  probe.stage.replaceChildren(

    el(
      'div',
      { class: 'row spread' },

      el('span', {
        class: 'attempt-label',
        text: `Încercarea ${current + 1} din ${total}`
      }),

      el('span', {
        class: 'muted',
        text: SHAPE_NAMES[shape] || shape
      })
    ),

    createProgress(current, total),

    el('p', {
      class: 'prompt',
      text: prompt
    }),

    board,

    instructions
  );

  // Actualizeaza figura cand se modifica dimensiunea.
  guideObserver = new ResizeObserver(() => {
    drawGuide(guide, shape, start);
  });

  guideObserver.observe(board);

  drawGuide(guide, shape, start);

  // Activeaza capturarea desenului.
  cleanupCapture = captureDrawing(

    canvas,
    board,
    start,

    // Functia apelata la finalul desenului.
    (attempt) => {

      cleanup();

      attempts.push(attempt);

      console.log(
        `Încercarea ${attempts.length}:`,
        attempt
      );

      if (attempts.length < total) {
        showNextAttempt();
      } else {
        showComparison();
        send();
      }
    },

    // Functia apelata in cazul unei erori.
    (message) => {

      probe.showError(
        message ? new Error(message) : null
      );
    }
  );
}

// ── Trecerea la desenul urmator ──────────────

function showNextAttempt() {

  probe.stage.replaceChildren(

    el('h3', {
      class: 'result-title',
      text: 'Prima încercare a fost înregistrată.'
    }),

    el('p', {
      text: 'Desenează din nou aceeași figură, din același punct.'
    }),

    el('p', {
      class: 'muted',
      text: 'Primul traseu va rămâne ascuns până la final.'
    }),

    el('button', {
      class: 'btn primary',
      type: 'button',
      text: 'Continuă cu a doua încercare',
      onclick: showChallenge
    })
  );
}

// ── Desenarea traseelor finale ──────────────

function renderTraces(canvas) {

  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;

  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);

  const ctx = canvas.getContext('2d');

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.clearRect(
    0,
    0,
    rect.width,
    rect.height
  );

  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  attempts.forEach((attempt, index) => {

    const points = attempt.points;

    if (!points.length) return;

    // Adaptare exclusiv pentru afisare.
    const scaleX = rect.width / attempt.canvasWidth;
    const scaleY = rect.height / attempt.canvasHeight;

    ctx.strokeStyle = COLORS[index % COLORS.length];

    ctx.beginPath();

    ctx.moveTo(
      points[0][0] * scaleX,
      points[0][1] * scaleY
    );

    for (let i = 1; i < points.length; i++) {

      ctx.lineTo(
        points[i][0] * scaleX,
        points[i][1] * scaleY
      );
    }

    ctx.stroke();
  });
}

// ── Informatii despre fiecare desen ─────────

function createMetrics(attempt, index) {

  return el(

    'div',
    { class: 'metric' },

    el('h3', {
      text: `Încercarea ${index + 1}`
    }),

    el('p', {
      text: `Puncte capturate: ${attempt.points.length}`
    }),

    el('p', {
      text: `Durată: ${(attempt.durationMs / 1000).toFixed(2)} s`
    }),

    el('p', {
      text: `Timp de reacție: ${Math.round(attempt.reactionTimeMs)} ms`
    }),

    el('p', {
      text: `Pointer: ${attempt.pointerType}`
    }),

    el('p', {
      text: `Presiune observată: ${
        attempt.pressureObserved
          ? 'Da'
          : 'Neconfirmată'
      }`
    })
  );
}

// ── Afisarea celor doua trasee ──────────────

function showComparison() {

  const canvas = el('canvas', {
    class: 'draw-canvas',
    'aria-label': 'Cele două trasee suprapuse'
  });

  const board = el(
    'div',
    { class: 'board' },
    canvas
  );

  const legend = el(

    'div',
    { class: 'legend' },

    el(
      'span',
      { class: 'legend-item' },

      el('span', {
        class: 'legend-color first-color'
      }),

      'Prima încercare'
    ),

    el(
      'span',
      { class: 'legend-item' },

      el('span', {
        class: 'legend-color second-color'
      }),

      'A doua încercare'
    )
  );

  const metrics = el(
    'div',
    { class: 'metrics' },

    ...attempts.map(createMetrics)
  );

  probe.stage.replaceChildren(

    el('h3', {
      class: 'result-title',
      text: 'Radiografia gesturilor tale'
    }),

    el('p', {
      class: 'muted',
      text: 'Cele două trasee reale, suprapuse fără corecții matematice.'
    }),

    board,

    legend,

    metrics,

    el('p', {
      id: 'analysis-status',
      class: 'instructions',
      text: 'Se trimit datele către server...'
    })
  );

  guideObserver = new ResizeObserver(() => {
    renderTraces(canvas);
  });

  guideObserver.observe(board);

  renderTraces(canvas);
}

// ── Trimiterea datelor la backend ───────────

async function send() {

  if (sending) return;

  sending = true;

  const status = document.querySelector('#analysis-status');

  const payload = {
    kind: 'unlabeled',

    device: attempts[0]?.pointerType || 'unknown',

    attempts: attempts
  };

  console.log('Date trimise către backend:', payload);

  try {

    const { result, attemptsLeft } =
      await probe.submit(payload);

    if (!result) {
      throw new Error('Serverul nu a returnat un verdict final.');
    }

    probe.showResult(result, attemptsLeft);

    status.textContent =
      'Datele au fost trimise către server.';

    if (attemptsLeft > 0) {

      probe.stage.append(

        el('button', {
          class: 'btn primary',
          type: 'button',
          text: 'Încearcă din nou',
          onclick: begin
        })
      );
    }

  } catch (error) {

    probe.showError(error);

    status.textContent =
      'Trimiterea datelor nu a putut fi confirmată.';

    probe.stage.append(

      el('button', {
        class: 'btn',
        type: 'button',
        text: 'Pornește o provocare nouă',
        onclick: begin
      })
    );

  } finally {
    sending = false;
  }
}

// Pornirea interfetei.
showStart();
