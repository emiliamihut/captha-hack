import { openProbe } from '/js/probe.js';
import { el } from '/js/ui.js';

// Pagina Ecou: schelet. Arată proba primită de la server și trimite un traseu de test,
// ca drumul pagină → server → fișier salvat → verdict să poată fi văzut de la început.
//
// Ce rămâne de construit aici:
//   - pânza de desen și înregistrarea pointerului, în locul butonului de test
//   - cele două încercări pe nevăzute, pornite din punctul auriu
//   - redarea suprapusă și radiografia măsurătorilor

const probe = await openProbe('ecou');

function showStart(label = 'Pornește proba') {
  probe.stage.replaceChildren(
    el('p', { text: 'Primești o formă de desenat de două ori, fără să vezi linia.' }),
    el('button', { class: 'btn primary', type: 'button', text: label, onclick: begin }),
  );
}

async function begin() {
  try {
    const { challenge } = await probe.start();
    showChallenge(challenge);
  } catch (error) {
    probe.showError(error);
  }
}

function showChallenge({ prompt, start, attempts }) {
  // `start` e punctul de pornire, ca fracțiune din lățimea și înălțimea pânzei.
  const dot = el('span', { class: 'start-dot', 'aria-hidden': 'true' });
  dot.style.left = `${start[0] * 100}%`;
  dot.style.top = `${start[1] * 100}%`;

  probe.stage.replaceChildren(
    el('p', { class: 'prompt', text: prompt }),
    el('div', { class: 'board' }, dot, el('p', { class: 'muted', text: 'Aici vine pânza de desen.' })),
    el('button', {
      class: 'btn',
      type: 'button',
      text: 'Trimite un traseu de test',
      onclick: () => send({ kind: 'test', device: 'synthetic', attempts: testAttempts(attempts) }),
    }),
  );
}

/** Cercuri generate, doar ca să existe ceva de trimis. Un punct e [x, y, milisecunde]. */
function testAttempts(count) {
  return Array.from({ length: count }, (_, attempt) => ({
    pointerType: 'synthetic',
    trusted: false,
    points: Array.from({ length: 64 }, (_, index) => {
      const angle = (index / 64) * 2 * Math.PI;
      const radius = 100 + attempt * 4;
      return [300 + radius * Math.cos(angle), 200 + radius * Math.sin(angle), index * 16];
    }),
  }));
}

async function send(payload) {
  try {
    const { result, attemptsLeft } = await probe.submit(payload);
    probe.showResult(result, attemptsLeft);
    if (attemptsLeft > 0) showStart('Încă o dată');
    else probe.stage.replaceChildren(el('p', { class: 'muted', text: 'Proba s-a încheiat.' }));
  } catch (error) {
    probe.showError(error);
  }
}

showStart();
