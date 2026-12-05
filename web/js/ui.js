import { LABELS } from '/shared/verdict.js';

/**
 * Creează un element. Textul intră doar prin `text` sau ca nod copil, niciodată ca HTML.
 *   el('a', { class: 'btn', href: '/', text: 'Înapoi', onclick: fn })
 */
export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === false || value === null || value === undefined) continue;
    if (name === 'text') node.textContent = value;
    else if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

export function verdictBadge(verdict, extraClass = '') {
  return el('span', {
    class: `badge ${extraClass}`.trim(),
    'data-verdict': verdict,
    text: LABELS[verdict] ?? verdict,
  });
}

/** Arată sau ascunde mesajul de eroare al paginii (elementul #error). */
export function showError(error) {
  const box = document.querySelector('#error');
  if (!box) return;
  box.hidden = !error;
  box.textContent = error ? (error.message ?? String(error)) : '';
}

/** „o încercare rămasă”, „2 încercări rămase”. */
export function attemptsText(count) {
  if (count <= 0) return 'nicio încercare rămasă';
  return count === 1 ? 'o încercare rămasă' : `${count} încercări rămase`;
}
