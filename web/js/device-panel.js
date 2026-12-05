import { createPairLink, getInfo, loadSession, pairDevice, releaseDevice } from './api.js';
import { el, showError } from './ui.js';

// Panoul "Dispozitiv", comun pentru pagina principala si pagina probei haptice.
//   fara dispozitiv   QR care leaga telefonul direct, helperul de trackpad, codul ca rezerva
//   cu dispozitiv     starea lui si "Leaga alt dispozitiv"

const LOCAL = ['localhost', '127.0.0.1'];

/** Adresa paginii de dispozitiv pe care o poate deschide telefonul: din retea, nu localhost. */
export async function deviceAddress() {
  let origin = location.origin;
  if (LOCAL.includes(location.hostname)) {
    const info = await getInfo().catch(() => ({ lanUrls: [] }));
    origin = info.lanUrls[0] ?? origin;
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

/** QR cu link de legare: telefonul care il scaneaza se leaga singur. Se reinnoieste cat sta pe ecran. */
function pairQr(address) {
  const img = el('img', { class: 'qr', alt: 'Cod QR pentru legarea telefonului', width: '148', height: '148' });
  const refresh = async () => {
    try {
      const { token, ttlMs } = await createPairLink();
      img.src = `/api/qr?url=${encodeURIComponent(`${address}#pair=${token}`)}`;
      // link nou putin inainte sa expire cel vechi
      setTimeout(() => {
        if (img.isConnected) refresh();
      }, Math.max(ttlMs - 30_000, 10_000));
    } catch (error) {
      showError(error);
    }
  };
  refresh();
  return img;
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

  const parts = [el('p', { text: 'Probele fizice trimit cifrele dispozitivului legat printr-un canal criptat, nu acestei pagini.' })];
  // telefonul isi tine cheia doar pe https: fara https, fara QR
  if (new URL(address).protocol !== 'https:') {
    parts.push(
      el('p', {
        class: 'muted small',
        text: 'Telefon Android: deschide pagina aceasta prin https (un tunel, vezi README) și codul QR apare aici.',
      }),
    );
  } else {
    parts.push(
      el(
        'div',
        { class: 'row' },
        pairQr(address),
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
      {},
      'Trackpadul MacBook-ului: rulează ',
      el('code', { text: 'npm run trackpad' }),
      ' în terminal și deschide linkul afișat acolo.',
    ),
    el('p', { class: 'muted' }, 'Pentru verificarea prin lumină pe acest calculator nu este necesar un telefon sau un cod QR.'),
    el(
      'p',
      { class: 'muted' },
      'Sau tastează aici codul afișat de dispozitiv (helperul, ori telefonul la ',
      el('a', { href: '/device/', target: '_blank', rel: 'noopener', class: 'mono', text: address }),
      '):',
    ),
    form,
  );
  return parts;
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
