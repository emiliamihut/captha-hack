import { loadSession, onProbeMessage, startProbe, submitProbe } from './api.js';
import { el, probePresentation, showError, verdictBadge } from './ui.js';
import { inGuide, verificationStep } from './verification-flow.js';

// Partea comună a paginilor de probă. O pagină de probă are în HTML:
//   #probe-title, #probe-description, #stage (locul probei), #outcome, #error
//
//   const probe = await openProbe('ecou');
//   const { challenge } = await probe.start();
//   …proba se joacă în probe.stage…
//   const { done, result } = await probe.submit({ … });
//   probe.showResult(result);

// O eroare neprinsă într-o pagină de probă ajunge pe ecran, nu doar în consolă.
window.addEventListener('unhandledrejection', (event) => showError(event.reason));
window.addEventListener('error', (event) => showError(event.error ?? new Error(event.message)));
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

export async function openProbe(id) {
  const session = await loadSession();
  let probe = session.probes.find((item) => item.id === id);
  if (!probe) throw new Error(`Proba „${id}” nu există pe server.`);

  const { title, description } = probePresentation(probe);
  document.title = `${title} · act.`;
  document.querySelector('#probe-title').textContent = title;
  document.querySelector('#probe-description').textContent = description;
  const stage = document.querySelector('#stage');
  const outcome = document.querySelector('#outcome');
  const status = el('div', { class: 'row' }, verdictBadge('pending', 'large'));
  const feedback = el('div', { class: 'row', hidden: true });
  outcome.replaceChildren(status, feedback);
  outcome.hidden = false;
  const guided = inGuide();
  const current = guided ? verificationStep(session).probe : null;
  const outOfOrder = guided && current?.id !== id;
  function canStart() {
    if (session.verdict === 'bot' || outOfOrder || probe.result?.verdict === 'human' || probe.result?.verdict === 'bot') return false;
    return probe.attemptsLeft > 0 && probe.inconclusiveAttemptsLeft > 0;
  }
  let starting = false;

  function showResult(result) {
    stage.replaceChildren();
    status.replaceChildren(verdictBadge(result.verdict, 'large'));
    if (result.verdict !== 'human') {
      location.replace('/');
      return;
    }
    feedback.hidden = false;
    feedback.replaceChildren(el('a', { class: 'btn', href: '/?verification=1', text: 'Continue' }));
  }

  function showUnavailable() {
    stage.replaceChildren();
    if (session.verdict === 'bot') {
      showResult({ verdict: 'bot' });
    } else if (probe.result) {
      showResult(probe.result);
    } else {
      feedback.hidden = false;
      feedback.replaceChildren(
        el('p', { class: 'muted', text: outOfOrder ? 'Finish the previous challenge first.' : 'No attempts remaining.' }),
        el('a', { class: 'btn', href: '/?verification=1', text: 'Back to verification' }),
      );
    }
  }

  return {
    /** Elementul în care proba își desenează interfața. */
    stage,
    feedback,
    canStart,
    showUnavailable,

    async start() {
      if (!canStart() || starting) throw new Error('You cannot start this challenge now.');
      starting = true;
      showError(null);
      feedback.hidden = true;
      try {
        const reply = await startProbe(id);
        const { attemptsLeft, inconclusiveAttemptsLeft } = reply;
        probe = { ...probe, attemptsLeft, inconclusiveAttemptsLeft };
        return reply;
      } finally {
        starting = false;
      }
    },

    async submit(payload) {
      showError(null);
      const reply = await submitProbe(id, payload);
      if (reply.done) {
        const { result, attemptsLeft, inconclusiveAttemptsLeft } = reply;
        probe = { ...probe, result, attemptsLeft, inconclusiveAttemptsLeft };
      }
      return reply;
    },

    /** Mesajele trimise de probă din server cu ctx.sendToPage(type, payload). */
    onMessage: (handler) => onProbeMessage(id, handler),

    showResult,
    showError,
  };
}
