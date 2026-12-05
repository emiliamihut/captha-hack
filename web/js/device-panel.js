import { HELPER_APP, HELPER_PORT } from '/shared/local-helper.js';
import { createPairLink, getInfo, loadSession, pairDevice, releaseDevice } from './api.js';
import { el, showError } from './ui.js';

// Panoul "Dispozitiv", comun pentru pagina principala si pagina probei haptice.
//   fara dispozitiv   doua optiuni: "Pe acest laptop" (trackpadul, prin helperul pornit pe
//                     acest Mac) si "Pe alt dispozitiv" (QR pentru telefon, codul ca rezerva)
//   cu dispozitiv     starea lui si "Leaga alt dispozitiv"

const LOCAL = ['localhost', '127.0.0.1'];
const HELPER_URL = `http://127.0.0.1:${HELPER_PORT}`;
// helperul de trackpad exista doar pe Mac; un iPad se da drept Mac, dar are ecran tactil
const ON_MAC = /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints < 2;
// Pagina deschisa de pe acest Mac (localhost) poate cauta singura helperul. De la alta adresa,
// browserul cere intai voie omului, deci intrebam helperul abia la clic.
const SAME_MAC = LOCAL.includes(location.hostname);
// cum se porneste helperul pentru serverul acestei pagini
const HELPER_COMMAND = SAME_MAC ? 'npm run trackpad' : `npm run trackpad -- ${location.origin}`;

const HELPER_ERRORS = {
  helper_offline: 'Helperul de trackpad nu e conectat la server. Uită-te în terminalul lui.',
  server_timeout: 'Serverul nu a răspuns helperului de trackpad. Încearcă din nou.',
  pair_link_expired: 'Legarea a expirat. Încearcă din nou.',
  device_already_bound: 'Sesiunea are deja un dispozitiv legat.',
  // doar aplicatia helper (helpers/trackpad/app) raspunde cu cele de mai jos
  denied: 'În helper ai refuzat pagina aceasta. Ca să te răzgândești, închide helperul, deschide-l din nou și apasă iar.',
  busy: 'Helperul are deja o întrebare pe ecran. Răspunde-i acolo, apoi apasă din nou.',
  not_enrolled: 'Mac-ul acesta nu e înscris la server: helperul are nevoie de cheia de înscriere. Apasă din nou după ce o ai.',
  bad_enroll_key: 'Cheia de înscriere nu a fost bună. Apasă din nou ca să o mai scrii o dată.',
  too_many_devices: 'Serverul are prea multe dispozitive înscrise.',
  replaced: 'Alt helper de trackpad s-a conectat în locul acestuia. Apasă din nou.',
  server_unreachable: 'Helperul de trackpad nu ajunge la server. Încearcă din nou.',
  server_refused: 'Serverul nu a primit helperul de trackpad.',
  superseded: 'Ai apăsat de două ori: a rămas doar ultima legare.',
};

let serverInfo = null; // /api/info, cerut o singura data
const info = () => (serverInfo ??= getInfo().catch(() => ({ lanUrls: [], helperApp: false })));

/** Intreaba helperul de trackpad de pe acest Mac (shared/local-helper.js). Arunca daca nu raspunde. */
async function askHelper(route, body, ms = 6000) {
  const response = await fetch(`${HELPER_URL}${route}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(ms),
  });
  return response.json();
}

/** Adresa paginii de dispozitiv pe care o poate deschide telefonul: din retea, nu localhost. */
export async function deviceAddress() {
  let origin = location.origin;
  if (LOCAL.includes(location.hostname)) {
    origin = (await info()).lanUrls[0] ?? origin;
  }
  return `${origin}/device/`;
}

async function act(action, onSession) {
  try {
    showError(null);
    onSession(await action());
  } catch (error) {
    showError(error);
  }
}

/**
 * Linkul helperului de trackpad: <pagina>#code=ABCD leaga dispozitivul cu acel cod, fara tastat.
 * Intoarce sesiunea dupa legare, sau null daca adresa nu are cod ori legarea nu a mers.
 */
async function pairFromLink() {
  const code = new URLSearchParams(location.hash.slice(1)).get('code');
  if (!code) return null;
  history.replaceState(null, '', location.pathname + location.search); // o reincarcare nu mai incearca
  try {
    showError(null);
    const session = await loadSession();
    if (session.device) await releaseDevice(); // linkul inseamna: foloseste dispozitivul acesta
    return await pairDevice(code);
  } catch (error) {
    showError(
      error.code === 'device_not_found'
        ? new Error('Linkul nu mai e valabil: dispozitivul e deja legat în altă pagină sau helperul s-a oprit. Ia linkul nou din terminalul helperului.')
        : error,
    );
    return null;
  }
}

/** Leaga din link acum si ori de cate ori adresa primeste alt #code. `onSession` primeste sesiunea. */
export function watchPairLink(onSession) {
  const run = async () => {
    const session = await pairFromLink();
    if (session) onSession(session);
  };
  window.addEventListener('hashchange', run);
  return run();
}

/**
 * QR cu link de legare: telefonul care il scaneaza se leaga singur. Se reinnoieste cat sta pe ecran.
 * Intoarce { img, refresh }; `refresh()` cere un link nou acum.
 */
function pairQr(address) {
  const img = el('img', { class: 'qr', alt: 'Cod QR pentru legarea telefonului', width: '148', height: '148' });
  let timer = null;
  const refresh = async () => {
    clearTimeout(timer);
    try {
      const { token, ttlMs } = await createPairLink();
      img.src = `/api/qr?url=${encodeURIComponent(`${address}#pair=${token}`)}`;
      // link nou putin inainte sa expire cel vechi
      timer = setTimeout(() => {
        if (img.isConnected) refresh();
      }, Math.max(ttlMs - 30_000, 10_000));
    } catch (error) {
      showError(error);
    }
  };
  refresh();
  return { img, refresh };
}

/**
 * Optiunea "Pe acest laptop": un clic leaga trackpadul, prin helperul pornit pe acest Mac:
 * aplicatia din bara de meniu (se descarca de aici) sau helperul din terminal.
 * `onFail()` e chemat dupa o legare nereusita (linkul de legare al sesiunii s-a schimbat).
 */
function laptopChoice(onSession, onFail) {
  const status = el('p', {
    class: 'status',
    'data-on': 'false',
    text: SAME_MAC ? 'Caut helperul de trackpad…' : 'Are nevoie de helperul de trackpad, pornit pe acest Mac',
  });
  const button = el('button', { class: 'btn primary', type: 'button', text: 'Folosește trackpadul', disabled: SAME_MAC });
  // cum ajunge helperul pe acest Mac: aplicatia, daca serverul o are, altfel din terminal
  const hint = el('div', { class: 'stack', hidden: SAME_MAC });
  const terminal = el('p', { class: 'muted small' }, 'Pornește helperul într-un terminal cu ', el('code', { text: HELPER_COMMAND }), '.');
  hint.append(terminal);
  info().then(({ helperApp }) => {
    if (!helperApp) return;
    terminal.replaceChildren('Sau, din codul proiectului: ', el('code', { text: HELPER_COMMAND }), '.');
    hint.prepend(
      el('p', { class: 'small', text: 'Nu ai helperul pe acest Mac? E o aplicație mică, fără instalare:' }),
      el('a', { class: 'btn', href: '/download/helper-mac.zip', download: 'EstiUman-Helper-mac.zip', text: 'Descarcă helperul (Mac)' }),
      el('p', {
        class: 'muted small',
        text: 'Dezarhivează fișierul descărcat (dublu clic) și deschide „Esti uman Helper”. Prima dată macOS îl oprește: permite-l din Configurări sistem → Intimitate și securitate → „Deschide oricum”. Apoi apasă aici „Folosește trackpadul”.',
      }),
    );
  });
  const box = el(
    'section',
    { class: 'choice' },
    el('h3', { text: 'Pe acest laptop' }),
    el('p', { class: 'muted', text: 'Simți vibrațiile cu un deget pe trackpadul MacBook-ului.' }),
    status,
    button,
    hint,
  );

  let usable = false;
  /** answer = raspunsul helperului, sau null daca nu a raspuns. */
  const show = (answer) => {
    const there = answer?.app === HELPER_APP;
    // aplicatia (are `known`) se conecteaza si la clic; helperul din terminal trebuie sa fie deja conectat
    usable = there && (answer.connected === true || 'known' in answer);
    status.dataset.on = String(usable);
    hint.hidden = there;
    button.disabled = SAME_MAC && !usable; // de la alta adresa, clicul e cel care intreaba
    if (!there) status.textContent = SAME_MAC ? 'Helperul de trackpad nu e pornit' : 'Helperul de trackpad nu răspunde';
    else if (answer.known === false) status.textContent = 'Helperul e pornit. La primul clic te întreabă dacă pagina aceasta are voie.';
    else if (usable) status.textContent = 'Helperul de trackpad e pornit';
    else status.textContent = 'Helperul de trackpad e pornit, dar nu e conectat la server';
  };

  // il cauta cat timp optiunea e pe ecran si el inca nu a raspuns: pornit intre timp, apare singur
  let looked = false;
  const look = async () => {
    if (!box.isConnected) return;
    // intr-un tab din fundal intreaba o singura data, apoi asteapta sa fie privit
    if (!usable && (!looked || !document.hidden)) {
      looked = true;
      const answer = await askHelper('/', undefined, 1500).catch(() => null);
      if (!box.isConnected) return;
      show(answer);
    }
    setTimeout(look, 3000);
  };
  if (SAME_MAC) setTimeout(look, 0); // dupa ce panoul ajunge in pagina

  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      showError(null);
      const { token } = await createPairLink();
      // termen lung: helperul poate astepta raspunsul omului (voie pentru pagina, cheia de inscriere)
      const reply = await askHelper('/pair', { token }, 300_000).catch(() => null);
      if (!reply) {
        show(null);
        throw new Error(
          SAME_MAC
            ? 'Helperul de trackpad nu răspunde. Pornește-l și încearcă din nou.'
            : 'Helperul de trackpad nu răspunde. Pornește-l pe acest Mac și, când browserul întreabă, dă-i voie paginii să ajungă la aplicațiile de pe acest Mac.',
        );
      }
      if (!reply.ok) throw new Error(HELPER_ERRORS[reply.error] ?? `Trackpadul nu s-a putut lega (${reply.error}).`);
      onSession(await loadSession());
    } catch (error) {
      showError(error);
      button.disabled = SAME_MAC && !usable;
      onFail();
    }
  });

  return box;
}

function pairForm(address, onSession) {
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
      onsubmit: (event) => {
        event.preventDefault();
        act(() => pairDevice(input.value), onSession);
      },
    },
    input,
    el('button', { class: 'btn primary', type: 'submit', text: 'Leagă' }),
  );

  const intro = el('p', {
    text: `Proba haptică trimite cifrele prin vibrații unui dispozitiv, nu paginii acesteia.${ON_MAC ? ' Alege unde vrei să le simți:' : ''}`,
  });
  const parts = [
    el('p', {
      class: 'muted small',
      text: 'Probele fizice trimit cifrele dispozitivului legat printr-un canal criptat, nu acestei pagini.',
    }),
  ];
  let qr = null;
  // telefonul isi tine cheia doar pe https: fara https, fara QR
  if (new URL(address).protocol !== 'https:') {
    parts.push(
      el('p', {
        class: 'muted small',
        text: 'Telefon Android: deschide pagina aceasta prin https (un tunel, vezi README) și codul QR apare aici.',
      }),
    );
  } else {
    qr = pairQr(address);
    parts.push(
      el(
        'div',
        { class: 'row' },
        qr.img,
        el(
          'div',
          { class: 'stack qr-hint' },
          el('p', { text: 'Telefon Android (Chrome): scanează codul și se leagă singur.' }),
          el('p', { class: 'muted small', text: 'Pe iPhone niciun browser nu poate vibra.' }),
        ),
      ),
    );
  }
  parts.push(
    el(
      'p',
      { class: 'muted' },
      'Sau tastează aici codul afișat de dispozitiv (telefonul la ',
      el('a', { href: '/device/', target: '_blank', rel: 'noopener', class: 'mono', text: address }),
      ', ori helperul de trackpad):',
    ),
    form,
    el('p', { class: 'muted' }, 'Pentru verificarea prin lumină pe acest calculator nu este necesar un telefon sau un cod QR.'),
  );
  // helperul de trackpad merge doar pe Mac: altundeva ramane doar celalalt dispozitiv
  if (!ON_MAC) return [intro, ...parts];
  return [
    intro,
    el(
      'div',
      { class: 'choices' },
      laptopChoice(onSession, () => qr?.refresh()),
      el('section', { class: 'choice' }, el('h3', { text: 'Pe alt dispozitiv' }), ...parts),
    ),
  ];
}

function deviceState(device, onSession) {
  // conectat nu inseamna inca pregatit: telefonul vibreaza abia dupa o atingere
  let status = 'deconectat';
  let hint = 'Dispozitivul nu mai răspunde. Redeschide pagina lui (sau repornește helperul) ori leagă alt dispozitiv.';
  if (device.connected && device.brightness) {
    status = device.ready ? 'pregătit' : 'conectat';
    hint = 'Helper pentru luminozitatea fizică. Alege Verificare prin lumină din lista probelor.';
  } else if (device.connected && !device.haptics) {
    status = 'nu poate vibra';
    hint = 'Browserul de pe dispozitivul acesta nu poate vibra (pe iPhone, niciunul nu poate). Leagă un telefon Android sau pornește helperul de trackpad (npm run trackpad).';
  } else if (device.connected && device.ready) {
    status = 'pregătit';
    hint = 'Cifrele probei haptice ajung doar acolo.';
  } else if (device.connected) {
    status = 'conectat';
    hint = 'Pe dispozitiv, atinge „Pregătește vibrațiile”, ca să poată vibra.';
  }
  return [
    el('p', { class: 'status', 'data-on': String(device.connected && device.ready), text: `${device.name} · ${status}` }),
    el('p', { class: 'muted', text: hint }),
    el(
      'div',
      { class: 'row' },
      el('button', { class: 'btn', type: 'button', text: 'Leagă alt dispozitiv', onclick: () => act(releaseDevice, onSession) }),
    ),
  ];
}

/**
 * Intoarce render(session), care deseneaza panoul in `container`.
 * `onSession(session)` primeste sesiunea noua dupa legare sau dezlegare.
 */
export function devicePanel(container, { address, onSession }) {
  return (session) => {
    const device = session.device;
    const state = device ? `${device.name}|${device.connected}|${device.ready}|${device.haptics}|${Boolean(device.brightness)}` : 'none';
    // nu redesenam daca nu s-a schimbat nimic: s-ar pierde ce a tastat omul (si QR-ul)
    if (container.dataset.state === state) return;
    container.dataset.state = state;
    container.replaceChildren(...(device ? deviceState(device, onSession) : pairForm(address, onSession)));
  };
}
