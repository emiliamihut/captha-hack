import { openProbe } from '/js/probe.js';
import { el, verdictBadge } from '/js/ui.js';
import { askMotion, startCapture } from './capture.js';

const probe = await openProbe('ecou');
const heading = document.querySelector('.exercise-heading');
const outcome = document.querySelector('#outcome');

// La strans date: /ecou/?kind=human&participant=p07&device=trackpad
// Serverul tine cont de kind si participant doar pornit cu ECOU_COLLECT=1.
const labels = new URLSearchParams(location.search);

const REJECTED = {
  short: 'The stroke was too short. Try again.',
  long: 'The stroke took too long. Try again.',
  cancel: 'The stroke was interrupted. Try again.',
};

// Decorative outlines for the review screen, in a 100 × 100 drawing area.
const SHAPE_GUIDES = {
  circle: 'M50 0 A50 50 0 1 1 50 100 A50 50 0 1 1 50 0 Z',
  heart: 'M50 97 C38 86 0 61 0 32 C0 7 29 -4 50 19 C71 -4 100 7 100 32 C100 61 62 86 50 97 Z',
  star: 'M50 2 L80 94 L2 37 L98 37 L20 94 Z',
};

function actionButton(label, action) {
  return el('button', { class: 'btn primary', type: 'button', text: label, onclick: action });
}

function drawShapeGuide(ctx, shape, padding) {
  const outline = SHAPE_GUIDES[shape];
  if (!outline) return;
  const { width, height } = ctx.canvas;
  const size = Math.min(width, height) - 2 * padding;
  ctx.save();
  ctx.translate((width - size) / 2, (height - size) / 2);
  ctx.scale(size / 100, size / 100);
  ctx.strokeStyle = '#b13b19';
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([3, 3]);
  ctx.stroke(new Path2D(outline));
  ctx.restore();
}

function renderDrawing({ points }, shape, index) {
  const canvas = el('canvas', {
    width: 480, height: 300, role: 'img', 'aria-label': `Drawing ${index + 1} with a ${shape} guide`,
  });
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  const padding = 24;
  const scale = Math.min(
    (canvas.width - 2 * padding) / Math.max(1, width),
    (canvas.height - 2 * padding) / Math.max(1, height),
  );
  const offsetX = (canvas.width - width * scale) / 2;
  const offsetY = (canvas.height - height * scale) / 2;

  drawShapeGuide(ctx, shape, padding);
  ctx.strokeStyle = '#1555ae';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  points.forEach(({ x, y }, pointIndex) => {
    const canvasX = offsetX + (x - left) * scale;
    const canvasY = offsetY + (y - top) * scale;
    if (pointIndex === 0) ctx.moveTo(canvasX, canvasY);
    else ctx.lineTo(canvasX, canvasY);
  });
  ctx.stroke();
  return canvas;
}

function startButton(label) {
  const button = actionButton(label, async () => {
    button.disabled = true;
    const outcomeWasHidden = outcome.hidden;
    try {
      // cererea de acord pleaca din clic si se incheie inainte sa porneasca timpul probei
      await askMotion();
      const { challenge } = await probe.start();
      showChallenge(challenge);
      outcome.replaceChildren();
    } catch (error) {
      outcome.hidden = outcomeWasHidden;
      probe.showError(error.code === 'no_attempts_left' ? 'No attempts remaining.' : 'Could not start verification.');
      button.disabled = false;
    }
  });
  return button;
}

/** `rounds` figuri, fiecare desenata de `perRound` ori, din punctul ei de pornire. */
function showChallenge({ rounds, attempts: perRound }) {
  const count = rounds.length * perRound;
  const attempts = [];
  const prompt = el('p', { class: 'prompt' });
  const status = el('p', { role: 'status' });
  const dot = el('span', { class: 'start-dot', 'aria-hidden': 'true' });
  const board = el('div', { class: 'board ecou-board', 'aria-label': 'Drawing board' }, dot);
  // cu mouse sau trackpad se poate desena si fara sa tii apasat
  const hint = matchMedia('(any-pointer: fine)').matches
    ? el('p', { class: 'small muted', text: 'Hold down to draw, or click the dot to start and click again to finish.' })
    : null;
  heading.hidden = true;
  probe.stage.replaceChildren(prompt, status, board, hint);

  const capture = startCapture(board, dot, {
    onDrawing(drawing, mode) {
      board.classList.toggle('drawing', drawing);
      // cursorul ramane ascuns si in afara panzei cat dureaza desenul
      document.documentElement.classList.toggle('ecou-drawing', drawing);
      if (drawing && mode === 'toggle') status.textContent = 'Click again to finish the stroke.';
    },
    onRejected: (reason) => showReady(REJECTED[reason]),
    onAttempt(attempt) {
      attempts.push(attempt);
      if (attempts.length < count) {
        showReady();
        return;
      }
      const device = attempts.every((item) => item.pointerType === attempts[0].pointerType)
        ? attempts[0].pointerType
        : 'unknown';
      const payload = {
        ...capture.finish(),
        device: labels.get('device') ?? device,
        kind: labels.get('kind') ?? undefined,
        participantId: labels.get('participant') ?? undefined,
        attempts,
      };
      const sketches = attempts.map((item, index) => renderDrawing(item, rounds[Math.floor(index / perRound)].shape, index));
      const drawings = el('section', { class: 'ecou-drawings', 'aria-label': 'Your drawings' }, sketches);
      const submitButton = actionButton('Submit drawings', () => submit(payload));
      probe.stage.replaceChildren(drawings, submitButton);
    },
  });

  function showReady(message) {
    const round = rounds[Math.floor(attempts.length / perRound)];
    const repeat = attempts.length % perRound > 0;
    prompt.textContent = round.prompt;
    dot.style.left = `${round.start[0] * 100}%`;
    dot.style.top = `${round.start[1] * 100}%`;
    const next = repeat ? 'Draw the same shape from memory, at the same size and in the same direction.'
      : 'Start at the blue dot.';
    status.textContent = `Drawing ${attempts.length + 1} of ${count}. ${message ?? next}`;
    capture.ready();
  }

  showReady();
}

async function submit(payload) {
  probe.stage.replaceChildren();
  outcome.replaceChildren(el('p', { class: 'muted', text: 'Verifying…' }));
  outcome.hidden = false;
  try {
    const { result, attemptsLeft } = await probe.submit(payload);
    const retry = attemptsLeft > 0 ? startButton('Try again') : null;
    const hint = result.verdict === 'bot' && retry ? el('p', {
      class: 'muted small', text: 'Draw each shape yourself and follow the on-screen instructions.',
    }) : null;
    outcome.replaceChildren(el('div', { class: hint ? 'stack' : 'row spread' },
      verdictBadge(result.verdict, 'large', result.message),
      hint,
      retry,
    ));
  } catch (error) {
    // serverul n-a raspuns sau s-a incurcat: proba e inca deschisa, desenele se pot retrimite
    if (error.code === 'offline' || error.status >= 500) {
      probe.showError('Could not submit the drawings.');
      outcome.replaceChildren(actionButton('Resubmit', () => submit(payload)));
      return;
    }
    probe.showError(error.code === 'expired' ? 'Verification expired.' : 'Could not complete verification.');
    outcome.replaceChildren(startButton('Try again'));
  }
}

if (probe.attemptsLeft > 0) probe.stage.replaceChildren(startButton('Start verification'));
else probe.stage.replaceChildren(el('p', { text: 'No attempts remaining.' }));
