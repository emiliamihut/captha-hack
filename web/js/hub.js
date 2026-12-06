import { issueToken, loadSession, newSession, onSessionChange } from './api.js';
import { deviceAddress, devicePanel, watchPairLink } from './device-panel.js';
import { attemptsText, el, probePresentation, showError, verdictBadge } from './ui.js';

// Pagina principală: probele, dispozitivul legat și verdictul sesiunii.

const RETURN_KEY = 'esti-uman.return';
const dialog = document.querySelector('#verification');
const checkbox = document.querySelector('#verify');

function showVerification() {
  if (!dialog.open) dialog.showModal();
  checkbox.checked = true;
  dialog.querySelector('#flow-title').focus();
}

dialog.addEventListener('close', () => { checkbox.checked = false; });
checkbox.addEventListener('change', showVerification);
document.querySelectorAll('[data-start]').forEach((button) => button.addEventListener('click', showVerification));

const nodes = {
  origin: document.querySelector('#origin'),
  probes: document.querySelector('#probes'),
  device: document.querySelector('#device'),
  deviceBody: document.querySelector('#device-body'),
  verdict: document.querySelector('#verdict'),
};

const VERDICT_TEXT = {
  pending: 'Complete a challenge to see your result.',
  human: 'Your verification passed.',
  unclear: 'The result was inconclusive. You can try another challenge.',
  bot: 'A challenge detected automated behavior.',
};

let renderDevice = () => {}; // panoul "Dispozitiv", gata dupa ce stim adresa din retea

/** Adresa la care se întoarce omul după verificare, dacă l-a trimis un site. */
const returnUrl = () => sessionStorage.getItem(RETURN_KEY);

function probeCard(probe) {
  const { title, description } = probePresentation(probe);
  const done = probe.result !== null;
  let state = el('span', { class: 'badge', text: 'Not started' });
  if (probe.status === 'active') state = el('span', { class: 'badge', text: 'In progress' });
  else if (done) state = verdictBadge(probe.result.verdict, '', probe.result.message);

  const action =
    probe.attemptsLeft > 0
      ? el('a', { class: done ? 'btn' : 'btn primary', href: `/${probe.id}/`, text: done ? `Retry ${title}` : `Start ${title}` })
      : null;

  return el(
    'article',
    { class: 'card probe' },
    el('div', { class: 'row spread' }, el('h3', { text: title }), state),
    el('p', { class: 'muted', text: description }),
    el('div', { class: 'row spread' }, action, el('span', { class: 'muted small', text: attemptsText(probe.attemptsLeft) })),
  );
}

function renderVerdict(session) {
  const decided = session.verdict !== 'pending';
  const back = returnUrl();
  nodes.verdict.replaceChildren(
    el(
      'div',
      { class: 'stack' },
      verdictBadge(session.verdict, 'large'),
      el('p', { class: 'muted', text: VERDICT_TEXT[session.verdict] }),
    ),
    el(
      'div',
      { class: 'row' },
      decided && back
        ? el('button', { class: 'btn primary', type: 'button', text: 'Return to site', onclick: () => goBack(back) })
        : null,
      el('button', { class: 'btn', type: 'button', text: 'New session', onclick: restart }),
    ),
  );
}

function render(session) {
  const back = returnUrl();
  nodes.origin.hidden = !back;
  if (back) {
    // Adresa vine din URL, deci poate fi orice. Serverul decide la final dacă e permisă.
    const site = URL.canParse(back) ? new URL(back).host : back;
    nodes.origin.textContent = `Verification requested by ${site}.`;
  }
  nodes.probes.replaceChildren(...session.probes.map(probeCard));
  nodes.device.hidden = !session.probes.some((probe) => probe.needsDevice);
  renderDevice(session);
  renderVerdict(session);
}

async function goBack(back) {
  try {
    const { redirect } = await issueToken(back);
    sessionStorage.removeItem(RETURN_KEY);
    location.assign(redirect);
  } catch (error) {
    showError(error);
  }
}

async function restart() {
  try {
    await newSession();
    location.assign('/?verification=1');
  } catch (error) {
    showError(error);
  }
}

async function main() {
  // Un site care cere verificarea trimite omul aici cu ?return=<adresa lui>.
  // Fiecare cerere primește o sesiune nouă: un verdict vechi nu se refolosește.
  const params = new URLSearchParams(location.search);
  const requested = params.get('return');
  if (requested || params.has('verification') || new URLSearchParams(location.hash.slice(1)).has('code')) showVerification();
  if (requested) {
    sessionStorage.setItem(RETURN_KEY, requested);
    await newSession();
    history.replaceState(null, '', '/');
  }

  const [session, address] = await Promise.all([loadSession(), deviceAddress()]);
  renderDevice = devicePanel(nodes.deviceBody, { address, onSession: render });
  render(session);
  await watchPairLink(render); // linkul helperului de trackpad: /#code=…

  onSessionChange(async () => {
    try {
      render(await loadSession());
    } catch (error) {
      showError(error);
    }
  });
}

main().catch(showError);
