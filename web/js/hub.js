import { LABELS } from '/shared/verdict.js';
import { issueToken, loadSession, newSession, onSessionChange } from './api.js';
import { deviceAddress, devicePanel, watchPairLink } from './device-panel.js';
import { attemptsText, el, showError, verdictBadge } from './ui.js';

// Pagina principală: probele, dispozitivul legat și verdictul sesiunii.

const RETURN_KEY = 'esti-uman.return';

const nodes = {
  origin: document.querySelector('#origin'),
  probes: document.querySelector('#probes'),
  device: document.querySelector('#device'),
  deviceBody: document.querySelector('#device-body'),
  verdict: document.querySelector('#verdict'),
};

const VERDICT_TEXT = {
  pending: 'Niciun verdict încă. Termină cel puțin o probă.',
  human: 'Cel puțin o probă a confirmat un om și niciuna nu a văzut un automat.',
  unclear: 'Probele terminate nu au putut confirma un om.',
  bot: 'O probă a văzut un comportament automat.',
};

let renderDevice = () => {}; // panoul "Dispozitiv", gata dupa ce stim adresa din retea

/** Adresa la care se întoarce omul după verificare, dacă l-a trimis un site. */
const returnUrl = () => sessionStorage.getItem(RETURN_KEY);

function probeCard(probe) {
  const done = probe.result !== null;
  let state = el('span', { class: 'badge', text: 'Neîncepută' });
  if (probe.status === 'active') state = el('span', { class: 'badge', text: 'În desfășurare' });
  else if (done) state = verdictBadge(probe.result.verdict);

  const action =
    probe.attemptsLeft > 0
      ? el('a', { class: done ? 'btn' : 'btn primary', href: `/${probe.id}/`, text: done ? 'Reia proba' : probe.id === 'brightness' ? 'Verificare prin lumină' : 'Începe' })
      : null;

  return el(
    'article',
    { class: 'card probe' },
    el('div', { class: 'row spread' }, el('h3', { text: probe.title }), state),
    el('p', { class: 'muted', text: probe.description }),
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
      decided ? verdictBadge(session.verdict, 'large') : el('span', { class: 'badge large', text: LABELS.pending }),
      el('p', { class: 'muted', text: VERDICT_TEXT[session.verdict] }),
    ),
    el(
      'div',
      { class: 'row' },
      decided && back
        ? el('button', { class: 'btn primary', type: 'button', text: 'Înapoi la site', onclick: () => goBack(back) })
        : null,
      el('button', { class: 'btn', type: 'button', text: 'Sesiune nouă', onclick: restart }),
    ),
  );
}

function render(session) {
  const back = returnUrl();
  nodes.origin.hidden = !back;
  if (back) {
    // Adresa vine din URL, deci poate fi orice. Serverul decide la final dacă e permisă.
    const site = URL.canParse(back) ? new URL(back).host : back;
    nodes.origin.textContent = `Verificare cerută de ${site}. La final te întorci acolo.`;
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
    location.assign('/');
  } catch (error) {
    showError(error);
  }
}

async function main() {
  // Un site care cere verificarea trimite omul aici cu ?return=<adresa lui>.
  // Fiecare cerere primește o sesiune nouă: un verdict vechi nu se refolosește.
  const requested = new URLSearchParams(location.search).get('return');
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
