import { existingSession, issueToken, loadSession, newSession, onSessionChange } from './api.js';
import { watchPairLink } from './device-panel.js';
import { attemptsText, el, probePresentation, showError, verdictBadge } from './ui.js';
import { enterGuide, verificationStep } from './verification-flow.js';

// Pagina principală: probele, dispozitivul legat și verdictul sesiunii.

const RETURN_KEY = 'esti-uman.return';
const dialog = document.querySelector('#verification');
const checkbox = document.querySelector('#verify');
const title = document.querySelector('#flow-title');
const initialTitle = title.textContent;
let starting = false;

function showVerification() {
  enterGuide();
  if (!dialog.open) dialog.showModal();
  checkbox.checked = true;
  title.focus();
}

dialog.addEventListener('close', () => { checkbox.checked = false; });
checkbox.addEventListener('change', () => { if (checkbox.checked) startVerification(); });
document.querySelectorAll('[data-start]').forEach((button) => button.addEventListener('click', startVerification));

const nodes = {
  origin: document.querySelector('#origin'),
  probes: document.querySelector('#probes'),
  verdict: document.querySelector('#verdict'),
};

const VERDICT_TEXT = {
  human: 'You passed all the challenges.',
  unclear: 'Verification stopped before all challenges could be completed.',
  bot: 'Automation detected. Verification stopped.',
};

/** Adresa la care se întoarce omul după verificare, dacă l-a trimis un site. */
const returnUrl = () => sessionStorage.getItem(RETURN_KEY);

function probeCard({ probe, index, status }, total) {
  const { title, description } = probePresentation(probe);
  const done = probe.result !== null;
  let state = el('span', { class: 'badge', text: 'Not started' });
  if (probe.status === 'active') state = el('span', { class: 'badge', text: 'In progress' });
  else if (done) state = verdictBadge(probe.result.verdict, '', probe.result.message);

  const action =
    status === 'pending'
      ? el('a', { class: done ? 'btn' : 'btn primary', href: `/${probe.id}/`, text: done ? `Retry ${title}` : `Start ${title}` })
      : null;

  return el(
    'article',
    { class: 'card probe' },
    el('p', { class: 'muted small', text: `Challenge ${index + 1} of ${total}` }),
    el('div', { class: 'row spread' }, el('h3', { text: title }), state),
    el('p', { class: 'muted', text: description }),
    probe.inconclusiveAttemptsLeft === 0
      ? el('p', { class: 'muted small', text: 'Inconclusive result limit reached.' })
      : el('div', { class: 'row spread' }, action, el('span', { class: 'muted small', text: attemptsText(probe.attemptsLeft) })),
  );
}

function renderVerdict(status) {
  const returnAllowed = status === 'human' || status === 'bot';
  const back = returnUrl();
  const content = [
    el(
      'div',
      { class: 'stack' },
      verdictBadge(status, 'large', status === 'bot' ? 'Rejected' : undefined),
      VERDICT_TEXT[status] ? el('p', { class: 'muted', text: VERDICT_TEXT[status] }) : null,
    ),
    status === 'bot' && !back ? null : el(
      'div',
      { class: 'row' },
      returnAllowed && back
        ? el('button', { class: 'btn primary', type: 'button', text: 'Return to site', onclick: () => goBack(back) })
        : null,
      status !== 'bot' ? el('button', { class: 'btn', type: 'button', text: 'New session', onclick: startVerification }) : null,
    ),
  ];
  nodes.verdict.replaceChildren(...content.filter(Boolean));
}

function render(session) {
  const back = returnUrl();
  nodes.origin.hidden = !back;
  if (back) {
    // Adresa vine din URL, deci poate fi orice. Serverul decide la final dacă e permisă.
    const site = URL.canParse(back) ? new URL(back).host : back;
    nodes.origin.textContent = `Verification requested by ${site}.`;
  }
  const step = verificationStep(session);
  title.textContent = step.status === 'bot' ? 'Access denied' : initialTitle;
  nodes.probes.replaceChildren(...(step.probe ? [probeCard(step, session.probes.length)] : []));
  renderVerdict(step.status);
}

async function goBack(back) {
  try {
    const { status } = verificationStep(await loadSession());
    if (status !== 'human' && status !== 'bot') return;
    const { redirect } = await issueToken(back);
    sessionStorage.removeItem(RETURN_KEY);
    location.assign(redirect);
  } catch (error) {
    showError(error);
  }
}

async function startVerification() {
  if (starting) return;
  starting = true;
  showVerification();
  showError(null);
  nodes.probes.replaceChildren();
  renderVerdict('pending');

  try {
    const previous = await existingSession();
    if (previous?.verdict === 'bot') {
      render(previous);
      return;
    }
    await newSession();
    location.assign('/?verification=1');
  } catch (error) {
    showError(error);
  } finally {
    starting = false;
  }
}

async function main() {
  // Un site care cere verificarea trimite omul aici cu ?return=<adresa lui>.
  // Fiecare cerere primește o sesiune nouă: un verdict vechi nu se refolosește.
  const params = new URLSearchParams(location.search);
  const requested = params.get('return');
  if (requested) {
    sessionStorage.setItem(RETURN_KEY, requested);
    history.replaceState(null, '', '/');
    await startVerification();
    return;
  }

  const pairing = new URLSearchParams(location.hash.slice(1)).has('code');
  if (!params.has('verification') && !pairing) {
    await watchPairLink((session) => {
      showVerification();
      render(session);
    });
    return;
  }
  showVerification();
  renderVerdict('pending');
  render(await loadSession());
  await watchPairLink(render); // linkul helperului de luminozitate pornit separat

  async function refresh() {
    try {
      render(await loadSession());
    } catch (error) {
      showError(error);
    }
  }
  onSessionChange(refresh);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) refresh();
  });
}

main().catch(showError);
