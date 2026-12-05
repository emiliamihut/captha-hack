import { LABELS } from '/shared/verdict.js';
import { getInfo, issueToken, loadSession, newSession, onSessionChange, pairDevice } from './api.js';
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

let lanUrl = null;

/** Adresa la care se întoarce omul după verificare, dacă l-a trimis un site. */
const returnUrl = () => sessionStorage.getItem(RETURN_KEY);

function probeCard(probe) {
  const done = probe.result !== null;
  let state = el('span', { class: 'badge', text: 'Neîncepută' });
  if (probe.status === 'active') state = el('span', { class: 'badge', text: 'În desfășurare' });
  else if (done) state = verdictBadge(probe.result.verdict);

  const action =
    probe.attemptsLeft > 0
      ? el('a', { class: done ? 'btn' : 'btn primary', href: `/${probe.id}/`, text: done ? 'Reia proba' : 'Începe' })
      : null;

  return el(
    'article',
    { class: 'card probe' },
    el('div', { class: 'row spread' }, el('h3', { text: probe.title }), state),
    el('p', { class: 'muted', text: probe.description }),
    el('div', { class: 'row spread' }, action, el('span', { class: 'muted small', text: attemptsText(probe.attemptsLeft) })),
  );
}

function deviceForm() {
  const input = el('input', {
    class: 'field code',
    name: 'code',
    maxlength: '4',
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: 'false',
    placeholder: 'cod',
    'aria-label': 'Codul afișat pe dispozitiv',
    required: true,
  });
  const form = el(
    'form',
    {
      class: 'row',
      onsubmit: async (event) => {
        event.preventDefault();
        try {
          showError(null);
          render(await pairDevice(input.value));
        } catch (error) {
          showError(error);
        }
      },
    },
    input,
    el('button', { class: 'btn primary', type: 'submit', text: 'Leagă' }),
  );
  const address = `${lanUrl ?? location.origin}/device/`;
  return [
    el('p', { text: 'Proba haptică trimite codul unui al doilea dispozitiv, nu acestei pagini.' }),
    el(
      'p',
      { class: 'muted' },
      'Deschide ',
      el('a', { href: '/device/', target: '_blank', rel: 'noopener', class: 'mono', text: address }),
      ' pe telefon sau pornește helperul, apoi tastează aici codul pe care îl vezi acolo.',
    ),
    form,
  ];
}

function renderDevice(session) {
  nodes.device.hidden = !session.probes.some((probe) => probe.needsDevice);
  const state = session.device ? `${session.device.name}|${session.device.connected}` : 'none';
  // Nu redesena formularul dacă nu s-a schimbat nimic: s-ar pierde ce a tastat omul.
  if (nodes.deviceBody.dataset.state === state) return;
  nodes.deviceBody.dataset.state = state;

  if (!session.device) {
    nodes.deviceBody.replaceChildren(...deviceForm());
    return;
  }
  nodes.deviceBody.replaceChildren(
    el('p', {
      class: 'status',
      'data-on': String(session.device.connected),
      text: `${session.device.name} · ${session.device.connected ? 'conectat' : 'deconectat'}`,
    }),
    el('p', {
      class: 'muted',
      text: session.device.connected
        ? 'Codul probei haptice ajunge doar acolo.'
        : 'Dispozitivul nu mai răspunde. Redeschide pagina lui ca să revină.',
    }),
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

  const [session, info] = await Promise.all([loadSession(), getInfo().catch(() => ({ lanUrls: [] }))]);
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  lanUrl = local ? (info.lanUrls[0] ?? null) : null;
  render(session);

  onSessionChange(async () => {
    try {
      render(await loadSession());
    } catch (error) {
      showError(error);
    }
  });
}

main().catch(showError);
