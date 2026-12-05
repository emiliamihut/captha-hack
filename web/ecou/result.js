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
  attempts.forEach((attempt, index) => {
    ctx.beginPath();
    ctx.strokeStyle = colors[index];
    ctx.setLineDash(index === 0 ? [] : [10, 8]);
    attempt.points.forEach((point, i) => {
      const x = xOffset + (point.x - left) * scale;
      const y = yOffset + (point.y - top) * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  });
  return canvas;
}

export function drawingResult(attempts) {
  const legend = attempts.map((attempt, i) => {
    const duration = seconds.format(attempt.duration / 1000);
    const item = el('span', { class: 'ecou-key', text: `Desenul ${i + 1} · ${duration}` });
    item.style.color = colors[i];
    return item;
  });
  return el('div', { class: 'ecou-result' },
    el('h3', { text: 'Desenele tale' }), overlay(attempts), el('div', { class: 'row' }, legend),
    el('p', { text: `Diferență de timp între desene: ${seconds.format(Math.abs(attempts[1].duration - attempts[0].duration) / 1000)}.` }),
  );
}

export function analysisResult(preview, attempts) {
  const panel = el('div', { class: 'ecou-result' }, el('h3', { text: 'Comparație' }));
  const pair = preview.comparison;
  if (pair) {
    panel.append(el('h3', { text: `Similaritate geometrică brută · ${pixels.format(pair.score)} / 100` }),
      el('p', { text: `Distanță medie: ${pixels.format(pair.mean_px)} px. RMS: ${pixels.format(pair.rmse_px)} px. Maxim: ${pixels.format(pair.max_px)} px.` }),
      el('p', { class: 'small muted', text: `Fără rotire, redimensionare sau mutarea punctelor de pornire. Abaterea RMS reprezintă ${pixels.format(100*pair.relative_rmse)}% din raza RMS a primului desen (${pixels.format(pair.radius_px)} px).` }));
  }
  if (pair?.start_offset_px != null) panel.append(el('p', { class: 'small muted', text: `Decalaj la pornire: ${pixels.format(pair.start_offset_px)} px. RMS relativ la start (doar diagnostic): ${pixels.format(pair.start_relative_rmse_px)} px.` }));
  if (preview.samplingGap) panel.append(el('p', { text: 'Captura are o întrerupere. Similaritatea brută nu poate fi calculată fiabil; repetă proba.' }));
  preview.ideals?.forEach((ideal, i) => {
    if (!ideal) return;
    const label = 'Albastru continuu: desenul tău. Portocaliu întrerupt: conturul matematic.';
    const points = ideal.points.map(([x, y]) => ({ x, y }));
    panel.append(el('h3', { text: `Desenul ${i+1} față de figura ideală · ${pixels.format(ideal.score)} / 100` }),
      overlay([attempts[i], { points }], label), el('p', { class: 'small muted', text: label }),
      el('p', { text: `Abatere RMS: ${pixels.format(ideal.rmse_px)} px. Distanța între început și sfârșit: ${pixels.format(ideal.closure_px)} px.` }));
  });
  const speed = preview.speedVariability;
  panel.append(el('h3', { text: 'Mișcare' }),
    el('p', { text: speed == null ? 'Date temporale insuficiente.' : `Diferență relativă între profilurile de viteză: ${pixels.format(speed)}%. Zero indică profiluri identice.` }),
    el('p', { text: preview.compatibility == null ? 'Compatibilitate cu comportamentul uman: neconcludentă. Lipsește o referință suficientă.' :
      `Compatibilitate cu referința: ${pixels.format(100*preview.compatibility)}%. Verdict: ${preview.verdict === 'human' ? 'pare om' : 'neconcludent'}.` }));
  return panel;
}
