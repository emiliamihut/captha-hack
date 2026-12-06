const labels = { human: 'Verified', unclear: 'Unclear', bot: 'Automation detected', pending: 'Awaiting verification' };

const probeCopy = {
  ecou: ['Echo', 'Draw two shapes, each twice. Try to repeat each shape from memory.'],
  brightness: ['Light', 'Count how many times your screen dims and returns to its original brightness.'],
  haptic: ['Haptics', 'Feel the vibrations and enter the code.'],
};

export function probePresentation(probe) {
  const [title, description] = probeCopy[probe.id] ?? [probe.title, probe.description];
  return { title, description };
}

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

export function verdictBadge(verdict, extraClass = '', message) {
  return el('span', {
    class: `badge ${extraClass}`.trim(),
    'data-verdict': verdict,
    text: message ?? labels[verdict] ?? verdict,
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
  if (count <= 0) return 'No attempts remaining';
  return count === 1 ? '1 attempt remaining' : `${count} attempts remaining`;
}
