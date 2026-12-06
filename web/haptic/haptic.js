import { loadSession, onSessionChange } from '/js/api.js';
import { ON_PHONE, OTHER_DEVICE, deviceAddress, devicePanel, watchPairLink } from '/js/device-panel.js';
import { armOwnDevice, ownDeviceLinked, replayOwnDevice } from '/js/own-device.js';
import { openProbe } from '/js/probe.js';
import { el } from '/js/ui.js';

// Pagina probei haptice, cifra cu cifra:
//   - cifra simtita se apasa pe tastele 1-5 (sau de la tastatura)
//   - bara de timp se goleste la fel pentru orice cifra; nimic nu merge in ritmul vibratiilor
//   - verdictul apare doar la final, fara confirmare dupa fiecare cifra

const probe = await openProbe('haptic');
let step = null; // pasul curent: { keys, busy, timer }

// Dispozitivul se leaga direct de aici, singur: trackpadul acestui laptop, prin helperul lui,
// sau telefonul Android pe care e deschisa pagina.
// Panoul arata ce e legat si sta ascuns cat timp se raspunde la cifre.
const panel = document.querySelector('#device-panel');

function syncPanel() {
  panel.hidden = step !== null || !probe.canStart();
}

if (probe.canStart()) {
  const showDevice = devicePanel(panel, { address: await deviceAddress(), onSession: (session) => showDevice(session), need: 'haptics' });
  showDevice(await loadSession());
  await watchPairLink(showDevice); // linkul helperului de trackpad: /haptic/#code=…
  onSessionChange(async () => {
    try {
      showDevice(await loadSession());
    } catch (error) {
      probe.showError(error);
    }
  });
}

// unde se simt vibratiile
let hold = 'Ține un deget pe trackpad.';
if (ON_PHONE) hold = 'Ține telefonul în mână.';
else if (OTHER_DEVICE) hold = 'Ține telefonul în mână sau un deget pe trackpad.';

function showStart(label = 'Pornește proba') {
  clearTimeout(step?.timer);
  step = null;
  syncPanel();
  if (!probe.canStart()) {
    probe.showUnavailable();
    return;
  }
  probe.stage.replaceChildren(
    el('p', {
      text: `${hold} Pentru fiecare cifră simți între 1 și 5 vibrații scurte, apoi apeși aici cifra simțită${ON_PHONE ? '' : ' (merg și tastele 1–5)'}.`,
    }),
    el('button', { class: 'btn primary', type: 'button', text: label, onclick: begin }),
  );
}

async function begin() {
  try {
    // atingerea de acum ii da telefonului voie sa vibreze
    if (ownDeviceLinked()) await armOwnDevice();
    const { challenge } = await probe.start();
    showStep(challenge);
  } catch (error) {
    probe.showError(error);
  }
}

function showStep({ step: number, length, maxDigit, windowMs }) {
  clearTimeout(step?.timer);
  const keys = Array.from({ length: maxDigit }, (_, index) =>
    el('button', { class: 'btn key', type: 'button', text: String(index + 1), onclick: () => answer(index + 1) }),
  );
  probe.stage.replaceChildren(
    el('p', { class: 'muted small', text: `Cifra ${number} din ${length}` }),
    el('p', { class: 'prompt', text: 'Câte vibrații ai simțit?' }),
    el('div', { class: 'keys' }, keys),
    el('div', { class: 'timebar', 'aria-hidden': 'true' }, el('span', { style: `animation-duration: ${windowMs}ms` })),
    // pe telefon, cifra se poate simti inca o data
    ownDeviceLinked()
      ? el('button', {
          class: 'btn',
          type: 'button',
          text: 'Simte din nou',
          onclick: (event) => {
            replayOwnDevice();
            event.currentTarget.disabled = true;
          },
        })
      : null,
  );
  step = { keys, busy: false, timer: setTimeout(timeUp, windowMs) };
  syncPanel();
}

function timeUp() {
  step = null;
  syncPanel();
  if (!probe.canStart()) {
    probe.showUnavailable();
    return;
  }
  probe.stage.replaceChildren(
    el('p', { text: 'Timpul pentru cifra asta a expirat.' }),
    el('button', { class: 'btn primary', type: 'button', text: 'Încearcă din nou', onclick: begin }),
  );
}

async function answer(digit) {
  if (!step || step.busy) return;
  const current = step;
  current.busy = true;
  for (const key of current.keys) key.disabled = true;
  try {
    const reply = await probe.submit({ digit });
    if (!reply.done) {
      showStep(reply.challenge);
      return;
    }
    clearTimeout(current.timer);
    step = null;
    panel.hidden = true;
    probe.showResult(reply.result);
  } catch (error) {
    probe.showError(error);
    if (step === current && (error.status === 0 || error.status === 400)) {
      // raspunsul nu a ajuns sau nu a fost primit: aceeasi cifra din nou
      current.busy = false;
      for (const key of current.keys) key.disabled = false;
    } else {
      showStart('Încearcă din nou'); // proba a expirat sau a fost repornita
    }
  }
}

// Tastele 1-5 de la tastatura merg ca butoanele.
document.addEventListener('keydown', (event) => {
  if (!step || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  const digit = Number(event.key);
  if (Number.isInteger(digit) && digit >= 1 && digit <= step.keys.length) {
    event.preventDefault();
    answer(digit);
  }
});

showStart();
