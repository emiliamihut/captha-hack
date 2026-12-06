import { loadSession, onProbeMessage, startProbe, submitProbe } from './api.js';
import { attemptsText, el, probePresentation, showError, verdictBadge } from './ui.js';

// Partea comună a paginilor de probă. O pagină de probă are în HTML:
//   #probe-title, #probe-description, #stage (locul probei), #outcome, #error
//
//   const probe = await openProbe('ecou');
//   const { challenge } = await probe.start();
//   …proba se joacă în probe.stage…
//   const { done, result, attemptsLeft } = await probe.submit({ … });
//   probe.showResult(result, attemptsLeft);

// O eroare neprinsă într-o pagină de probă ajunge pe ecran, nu doar în consolă.
window.addEventListener('unhandledrejection', (event) => showError(event.reason));
window.addEventListener('error', (event) => showError(event.error ?? new Error(event.message)));

export async function openProbe(id) {
  const navigation = performance.getEntriesByType('navigation')[0];
  const session = await loadSession({ resetEcou: id === 'ecou' && navigation?.type === 'reload' });
  const probe = session.probes.find((item) => item.id === id);
  if (!probe) throw new Error(`Proba „${id}” nu există pe server.`);

  const { title, description } = probePresentation(probe);
  document.title = `${title} · imperfect.`;
  document.querySelector('#probe-title').textContent = title;
  document.querySelector('#probe-description').textContent = description;
  const outcome = document.querySelector('#outcome');

  return {
    /** Elementul în care proba își desenează interfața. */
    stage: document.querySelector('#stage'),
    attemptsLeft: probe.attemptsLeft,

    async start() {
      showError(null);
      outcome.hidden = true;
      return startProbe(id);
    },

    async submit(payload) {
      showError(null);
      return submitProbe(id, payload);
    },

    /** Mesajele trimise de probă din server cu ctx.sendToPage(type, payload). */
    onMessage: (handler) => onProbeMessage(id, handler),

    /** Afișează verdictul probei. Radiografia proprie a probei se poate adăuga în #outcome. */
    showResult(result, attemptsLeft) {
      outcome.hidden = false;
      outcome.replaceChildren(
        el('div', { class: 'row spread' }, verdictBadge(result.verdict, 'large'), el('span', { class: 'muted small', text: attemptsText(attemptsLeft) })),
        typeof result.details?.note === 'string' ? el('p', { class: 'muted', text: result.details.note }) : null,
        el('a', { class: 'btn', href: '/?verification=1', text: 'Back to challenges' }),
      );
    },

    showError,
  };
}
