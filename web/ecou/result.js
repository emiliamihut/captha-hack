import { el } from '/js/ui.js';

const colors = ['#1555ae', '#b13b19'];
const seconds = new Intl.NumberFormat('ro-RO', { style: 'unit', unit: 'second', maximumFractionDigits: 2 });
const pixels = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 1 });

function overlay(attempts, label = 'Cele două desene suprapuse, primul cu linie continuă și al doilea cu linie întreruptă.') {
  const canvas = el('canvas', {
    class: 'ecou-overlay', width: 960, height: 480, role: 'img',
    'aria-label': label,
  });
  const points = attempts.flatMap((attempt) => attempt.points);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  const scale = Math.min(912 / Math.max(1, width), 432 / Math.max(1, height));
  const xOffset = (canvas.width - scale * width) / 2;
  const yOffset = (canvas.height - scale * height) / 2;
  const ctx = canvas.getContext('2d');
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  /** Deseneaza ce s-a trasat pana la `elapsed` ms; fara argument, tot. */
  function draw(elapsed = Infinity) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    attempts.forEach((attempt, index) => {
      ctx.beginPath();
      ctx.strokeStyle = colors[index];
      ctx.setLineDash(index === 0 ? [] : [10, 8]);
      attempt.points.forEach((point, i) => {
        if (point.t > elapsed) return;
        const x = xOffset + (point.x - left) * scale;
        const y = yOffset + (point.y - top) * scale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });
  }
  draw();
  return { canvas, draw };
}

/** Reda desenele in timpul lor real, ca sa se vada si ritmul, nu doar forma. */
function player(draw, duration) {
  let frame;
  return function replay() {
    cancelAnimationFrame(frame);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      draw();
      return;
    }
    const began = performance.now();
    frame = requestAnimationFrame(function step(now) {
      const elapsed = now - began;
      draw(elapsed);
      if (elapsed < duration) frame = requestAnimationFrame(step);
    });
  };
}

/** Desenele, cate o panza pe figura: primul desen si repetarea lui, suprapuse. */
export function drawingResult(attempts, perRound = 2) {
  const panel = el('div', { class: 'ecou-result' }, el('h3', { text: 'Desenele tale' }));
  const replays = [];
  for (let first = 0; first < attempts.length; first += perRound) {
    const pair = attempts.slice(first, first + perRound);
    const { canvas, draw } = overlay(pair);
    const replay = player(draw, Math.max(...pair.map((attempt) => attempt.duration)));
    replay();
    replays.push(replay);
    const legend = pair.map((attempt, i) => {
      const duration = seconds.format(attempt.duration / 1000);
      const item = el('span', { class: 'ecou-key', text: `Desenul ${first + i + 1} · ${duration}` });
      item.style.color = colors[i];
      return item;
    });
    panel.append(canvas, el('div', { class: 'row' }, legend));
  }
  panel.append(el('button', { class: 'btn', type: 'button', text: 'Redă din nou', onclick: () => replays.forEach((replay) => replay()) }));
  return panel;
}

const MARKS = { human: '✓', bot: '✗', wrong: '✗', none: '–' };
const MEANING = { bot: 'indiciu de program', wrong: 'nu e ce s-a cerut', human: 'firesc', none: 'nu se poate spune' };

/** Radiografia: fiecare verificare, cu rezultatul pe desene sau pe figuri. Doar in demo. */
function checklist(checks) {
  const rows = new Map();
  for (const check of checks) {
    if (!rows.has(check.id)) rows.set(check.id, { label: check.label, states: [] });
    rows.get(check.id).states.push(check.state);
  }
  return el('ul', { class: 'ecou-checks' }, [...rows.values()].map(({ label, states }) => {
    const worst = ['bot', 'wrong', 'human'].find((state) => states.includes(state)) ?? 'none';
    return el('li', { 'data-state': worst },
      el('span', { class: 'ecou-marks', 'aria-hidden': 'true', text: states.map((state) => MARKS[state]).join(' ') }),
      el('span', { text: label }),
      el('span', { class: 'small muted', text: MEANING[worst] }));
  }));
}

/** Ce a masurat motorul Python la o figura. */
function comparison(round, attempts, number) {
  const parts = [el('h3', { text: `Figura ${number}: comparație` })];
  const pair = round.comparison;
  if (pair) {
    parts.push(el('h3', { text: `Similaritate geometrică brută · ${pixels.format(pair.score)} / 100` }),
      el('p', { text: `Distanță medie: ${pixels.format(pair.mean_px)} px. RMS: ${pixels.format(pair.rmse_px)} px. Maxim: ${pixels.format(pair.max_px)} px.` }),
      el('p', { class: 'small muted', text: `Fără rotire, redimensionare sau mutarea punctelor de pornire. Abaterea RMS reprezintă ${pixels.format(100*pair.relative_rmse)}% din raza RMS a primului desen (${pixels.format(pair.radius_px)} px).` }));
  }
  if (pair?.start_offset_px != null) parts.push(el('p', { class: 'small muted', text: `Decalaj la pornire: ${pixels.format(pair.start_offset_px)} px. RMS relativ la start (doar diagnostic): ${pixels.format(pair.start_relative_rmse_px)} px.` }));
  if (round.samplingGap) parts.push(el('p', { text: 'Captura are o întrerupere. Similaritatea brută nu poate fi calculată fiabil; repetă proba.' }));
  round.ideals?.forEach((ideal, i) => {
    if (!ideal) return;
    const label = 'Albastru continuu: desenul tău. Portocaliu întrerupt: conturul matematic.';
    const points = ideal.points.map(([x, y]) => ({ x, y }));
    parts.push(el('h3', { text: `Desenul ${i+1} față de figura ideală · ${pixels.format(ideal.score)} / 100` }),
      overlay([attempts[i], { points }], label).canvas, el('p', { class: 'small muted', text: label }),
      el('p', { text: `Abatere RMS: ${pixels.format(ideal.rmse_px)} px. Distanța între început și sfârșit: ${pixels.format(ideal.closure_px)} px.` }));
  });
  const speed = round.speedVariability;
  parts.push(el('h3', { text: 'Mișcare' }),
    el('p', { text: speed == null ? 'Date temporale insuficiente.' : `Diferență relativă între profilurile de viteză: ${pixels.format(speed)}%. Zero indică profiluri identice.` }),
    round.compatibility == null ? null
      : el('p', { text: `Compatibilitate cu referința: ${pixels.format(100*round.compatibility)}%.` }));
  return parts;
}

export function analysisResult(preview, attempts) {
  const panel = el('div', { class: 'ecou-result' });
  if (preview.checks?.length) {
    panel.append(el('h3', { text: 'Radiografie' }),
      el('p', { class: 'small muted', text: 'Un semn pentru fiecare desen sau figură. Lista apare doar pe calculatorul pe care rulează serverul.' }),
      checklist(preview.checks));
  }
  // fara motorul Python, runda e goala si nu are ce arata
  const perRound = attempts.length / (preview.rounds?.length || 1);
  preview.rounds?.forEach((round, index) => {
    if (round) panel.append(...comparison(round, attempts.slice(index * perRound, (index + 1) * perRound), index + 1).filter(Boolean));
  });
  return panel;
}
