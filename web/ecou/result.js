import { el } from '/js/ui.js';

const colors = ['#1555ae', '#b13b19'];
const seconds = new Intl.NumberFormat('ro-RO', { style: 'unit', unit: 'second', maximumFractionDigits: 2 });
const pixels = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 1 });

function overlay(attempts) {
  const canvas = el('canvas', {
    class: 'ecou-overlay', width: 960, height: 480, role: 'img',
    'aria-label': 'Cele două desene suprapuse, primul cu linie continuă și al doilea cu linie întreruptă.',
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

export function analysisResult(preview) {
  const panel = el('div', { class: 'ecou-result' }, el('h3', { text: 'Comparație' }));
  if (!preview.comparison) return panel;
  panel.append(
    el('h3', { text: `Asemănare geometrică · ${pixels.format(preview.comparison.similarity)} / 100` }),
    el('p', {}, 'Distanța medie dintre linii: ', el('strong', { text: `${pixels.format(preview.comparison.meanPx)} px` })),
    el('p', { text: `La final, capetele sunt la ${pixels.format(preview.comparison.endPx)} px unul de altul după alinierea punctelor de pornire.` }),
    el('p', { class: 'small muted', text: 'Suprapunem punctele de pornire și comparăm 128 de poziții, la distanțe egale de-a lungul fiecărei linii.' }),
  );
  if (preview.circles) {
    panel.append(el('p', { text: 'Pentru fiecare desen, estimăm un cerc din primul sfert al liniei și măsurăm cât se abate restul traseului de la el.' }));
    preview.circles.forEach((circle, i) => {
      const description = circle
        ? `abatere medie de ${pixels.format(circle.deviation_px)} px. Raza estimată la început: ${pixels.format(circle.initial_radius_px)} px. Din întregul desen: ${pixels.format(circle.final_radius_px)} px.`
        : 'traseul nu definește suficient de clar un cerc.';
      panel.append(el('p', {}, el('strong', { text: `Desenul ${i + 1} · ` }), description));
    });
  }
  return panel;
}
