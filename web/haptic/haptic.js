import { openProbe } from '/js/probe.js';
import { el } from '/js/ui.js';

// Pagina probei haptice: schelet. Cere codul întreg într-un singur câmp.
//
// Ce rămâne de construit aici:
//   - introducerea cifră cu cifră, cu aceeași fereastră de timp pentru fiecare
//   - nimic pe ecran care să meargă în ritmul vibrațiilor (animații, contoare)
//   - verdictul doar la final, fără confirmare după fiecare cifră

const probe = await openProbe('haptic');

function showStart(label = 'Pornește proba') {
  probe.stage.replaceChildren(
    el('p', { text: 'Ține dispozitivul legat în mână. Vei simți un cod din vibrații.' }),
    el('button', { class: 'btn primary', type: 'button', text: label, onclick: begin }),
  );
}

async function begin() {
  try {
    const { challenge } = await probe.start();
    showAnswer(challenge);
  } catch (error) {
    probe.showError(error);
  }
}

function showAnswer({ length, maxDigit }) {
  const input = el('input', {
    class: 'field code',
    inputmode: 'numeric',
    autocomplete: 'off',
    maxlength: String(length),
    pattern: `[1-${maxDigit}]{${length}}`,
    'aria-label': 'Codul simțit',
    required: true,
  });
  const form = el(
    'form',
    { class: 'row', onsubmit: (event) => answer(event, input) },
    input,
    el('button', { class: 'btn primary', type: 'submit', text: 'Verifică' }),
  );
  probe.stage.replaceChildren(
    el('p', { text: `Tastează cele ${length} cifre pe care le-ai simțit. Fiecare e între 1 și ${maxDigit}.` }),
    form,
  );
  input.focus();
}

async function answer(event, input) {
  event.preventDefault();
  try {
    const digits = [...input.value].map(Number);
    const { result, attemptsLeft } = await probe.submit({ digits });
    probe.showResult(result, attemptsLeft);
    if (result.verdict !== 'human' && attemptsLeft > 0) showStart('Încearcă din nou');
    else probe.stage.replaceChildren(el('p', { class: 'muted', text: 'Proba s-a încheiat.' }));
  } catch (error) {
    probe.showError(error);
  }
}

showStart();
