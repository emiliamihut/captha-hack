import { openProbe } from '/js/probe.js';
import { el, verdictBadge } from '/js/ui.js';
import { askMotion, startCapture } from './capture.js';
import { analysisResult, drawingResult } from './result.js';

const probe = await openProbe('ecou');

// La strans date: /ecou/?kind=human&participant=p07&device=trackpad
// Serverul tine cont de kind si participant doar pornit cu ECOU_COLLECT=1.
const labels = new URLSearchParams(location.search);

const REJECTED = {
  short: 'Am primit prea puține puncte. Încearcă din nou.',
  long: 'Desenul a durat prea mult. Încearcă din nou.',
  cancel: 'Desenul a fost întrerupt. Încearcă din nou.',
};

function startButton(label) {
  const button = el('button', { class: 'btn primary', type: 'button', text: label });
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      // cererea de acord pleaca din clic si se incheie inainte sa porneasca timpul probei
      await askMotion();
      const { challenge } = await probe.start();
      showChallenge(challenge);
    } catch (error) {
      probe.showError(error);
      button.disabled = false;
    }
  });
  return button;
}

/** `rounds` figuri, fiecare desenata de `perRound` ori, din punctul ei de pornire. */
function showChallenge({ rounds, attempts: perRound }) {
  const count = rounds.length * perRound;
  const attempts = [];
  const prompt = el('p', { class: 'prompt' });
  const status = el('p', { role: 'status' });
  const dot = el('span', { class: 'start-dot', 'aria-hidden': 'true' });
  const board = el('div', { class: 'board ecou-board', 'aria-label': 'Zona de desen Ecou' }, dot);
  // cu mouse sau trackpad se poate desena si fara sa tii apasat
  const hint = matchMedia('(any-pointer: fine)').matches
    ? el('p', { class: 'small muted', text: 'Ține apăsat cât desenezi. Pe trackpad poți și altfel: un clic pe punct pornește desenul, al doilea îl oprește.' })
    : null;
  probe.stage.replaceChildren(prompt, status, board, hint);

  const capture = startCapture(board, dot, {
    onDrawing(drawing, mode) {
      board.classList.toggle('drawing', drawing);
      // cursorul ramane ascuns si in afara panzei cat dureaza desenul
      document.documentElement.classList.toggle('ecou-drawing', drawing);
      if (drawing && mode === 'toggle') status.textContent = 'Desenezi. Apasă încă o dată ca să te oprești.';
    },
    onRejected: (reason) => showReady(REJECTED[reason]),
    onAttempt(attempt) {
      attempts.push(attempt);
      if (attempts.length < count) {
        showReady();
        return;
      }
      const device = attempts.every((item) => item.pointerType === attempts[0].pointerType)
        ? attempts[0].pointerType
        : 'unknown';
      void send(perRound, {
        ...capture.finish(),
        device: labels.get('device') ?? device,
        kind: labels.get('kind') ?? undefined,
        participantId: labels.get('participant') ?? undefined,
        attempts,
      });
    },
  });

  function showReady(message) {
    const round = rounds[Math.floor(attempts.length / perRound)];
    const repeat = attempts.length % perRound > 0;
    prompt.textContent = round.prompt;
    dot.style.left = `${round.start[0] * 100}%`;
    dot.style.top = `${round.start[1] * 100}%`;
    const next = repeat ? 'Repetă desenul dinainte din memorie, în aceeași direcție și la aceeași mărime.'
      : attempts.length === 0 ? 'Pornește din punctul albastru.'
        : 'Figură nouă, din alt punct. Pornește din punctul albastru.';
    status.textContent = `Desenul ${attempts.length + 1} din ${count}. ${message ?? next}`;
    capture.ready();
  }

  showReady();
}

function send(perRound, payload) {
  probe.stage.replaceChildren(drawingResult(payload.attempts, perRound));
  const outcome = document.querySelector('#outcome');
  outcome.hidden = false;
  return submit(payload, outcome);
}

async function submit(payload, outcome) {
  outcome.replaceChildren(el('p', { role: 'status', text: 'Se analizează desenele…' }));
  try {
    const { result, attemptsLeft, preview } = await probe.submit(payload);
    if (preview) {
      outcome.replaceChildren(verdictBadge(result.verdict, 'large'), analysisResult(preview, payload.attempts));
      outcome.append(el('a', { class: 'btn', href: '/', text: 'Înapoi la probe' }));
    } else probe.showResult(result, attemptsLeft);
    if (attemptsLeft > 0) outcome.append(startButton('Desenează din nou'));
  } catch (error) {
    probe.showError(error);
    // serverul n-a raspuns sau s-a incurcat: proba e inca deschisa, desenele se pot retrimite
    if (error.code === 'offline' || error.status >= 500) {
      outcome.replaceChildren(
        el('p', { text: 'Desenele nu au ajuns la server. Sunt încă aici și le poți trimite din nou.' }),
        el('button', { class: 'btn primary', type: 'button', text: 'Trimite din nou', onclick: () => submit(payload, outcome) }),
      );
      return;
    }
    outcome.replaceChildren(el('p', { text: 'Nu am primit rezultatul analizei.' }), startButton('Pornește o probă nouă'));
  }
}

if (probe.attemptsLeft > 0) probe.stage.replaceChildren(startButton('Pornește proba'));
else probe.stage.replaceChildren(el('p', { text: 'Proba s-a încheiat.' }));
