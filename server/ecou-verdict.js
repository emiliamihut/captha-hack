import { distanceFromIdeal, resemblance } from './ecou-ideal.js';
import { difference, signature } from './ecou-replay.js';

// Verdictul Ecou din ce a inregistrat pagina. Nu intreaba "e imperfect?", fiindca un
// program isi poate adauga greseli. Intreaba daca desenul arata ca miscarea unei maini
// si daca semnalele se potrivesc intre ele.
//
// Fiecare verificare spune 'human', 'bot' sau 'none' (nu se poate pronunta: semnalul
// lipseste sau nu e destul). Ce lipseste nu e pedepsit.
// Proba are mai multe runde: in fiecare, aceeasi figura desenata de doua ori. Verdictul
// se da pe toate desenele la un loc.
//   - o imposibilitate (decisive) da singura "bot"
//   - indiciile de program se aduna; de la BOT_WEIGHT in sus e "bot". Aceeasi verificare
//     picata la mai multe desene conteaza o data: o ciudatenie a dispozitivului apare in
//     toate si nu trebuie sa ajunga singura la "bot". Picata la un singur desen din trei
//     sau mai multe e un indiciu slab: un program greseste la fel de fiecare data, o mana nu
//   - "human" cere o inregistrare completa, cel mult un indiciu slab si destule
//     verificari trecute
//   - restul e "unclear"
// Pragurile vin din desene reale facute pe trackpad si din imitatorii din teste; cu mai
// multe desene, de pe mai multe dispozitive, trebuie masurate din nou.

const BOT_WEIGHT = 3;
// cata parte din verificari trebuie trecuta; restul pot lipsi (degetul nu are cursor)
const HUMAN_SHARE = 0.6;
const CLOCK_SLACK_MS = 250;
const PER_ROUND = 2;
// Sub aceasta distanta de figura ideala, desenul e prea exact pentru o mana. Desenele
// reale masurate stau la cel putin 0.06 (cerc) si 0.10 (inima, stea).
const IDEAL_LIMIT = { circle: 0.04, heart: 0.08, star: 0.08 };
// Ce inseamna ca desenul e figura ceruta: cat de mult poate sa se abata de la ea si cate
// colturi ascutite are. Desenele reale masurate: abatere pana la 0.12 (cerc), 0.37
// (inima), 0.54 (stea); colturi 0 (cerc), 1-3 (inima), 3-5 (stea).
const FIGURE = {
  circle: { limit: 0.18, corners: [0, 1] },
  heart: { limit: 0.48, corners: [1, Infinity] },
  star: { limit: 0.65, corners: [3, Infinity] },
};
// Figura ceruta trebuie sa fie si cea cu care desenul seamana cel mai bine, cu atata
// avans fata de celelalte. Desenele reale au cel putin 1.27; altceva decat s-a cerut, sub 1.1.
const FIGURE_LEAD = 1.15;
const FIGURE_STRETCH = 4;
const GRID_MS = 16;

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const deviation = (values, center = mean(values)) => Math.sqrt(mean(values.map((value) => (value - center) ** 2)));
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const human = (value) => ({ state: 'human', value });
const none = (value = null) => ({ state: 'none', value });
const bot = (value, weight = 1) => ({ state: 'bot', value, weight });
const decisive = (value) => ({ state: 'bot', value, weight: BOT_WEIGHT, decisive: true });
// Nu e semn de program, dar nici proba facuta: cu el verdictul nu poate fi "human".
const wrong = (value) => ({ state: 'wrong', value });

/** Punctele unei incercari ca [x, y, t], oricare ar fi formatul primit. */
const track = (attempt) => attempt.points.map((point) => (Array.isArray(point) ? point : [point.x, point.y, point.t]));

/** Viteza de-a lungul desenului, la pasi egali de timp, usor netezita. */
function motion(points) {
  const duration = points.at(-1)[2] - points[0][2];
  const count = Math.floor(duration / GRID_MS) + 1;
  if (count < 12) return null;
  const xs = [];
  const ys = [];
  let j = 0;
  for (let i = 0; i < count; i += 1) {
    const time = points[0][2] + i * GRID_MS;
    while (j < points.length - 2 && points[j + 1][2] < time) j += 1;
    const span = points[j + 1][2] - points[j][2];
    const part = span > 0 ? Math.min(1, Math.max(0, (time - points[j][2]) / span)) : 0;
    xs.push(points[j][0] + part * (points[j + 1][0] - points[j][0]));
    ys.push(points[j][1] + part * (points[j + 1][1] - points[j][1]));
  }
  const smooth = (values) => values.map((_, i) => mean(values.slice(Math.max(0, i - 2), i + 3)));
  // viteza e drumul parcurs, nu deplasarea: la un colt drumul nu se scurteaza
  const speed = [];
  for (let i = 1; i < count - 1; i += 1) {
    speed.push((Math.hypot(xs[i + 1] - xs[i], ys[i + 1] - ys[i]) + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1])) / 2);
  }
  return { speed: smooth(speed) };
}

// ── Verificarile unei incercari ──────────────────────────────────────────────

/** Mana porneste din loc, incetineste in curbe si se opreste; un program merge egal. */
function speedVaries(move) {
  if (!move) return none();
  const variation = deviation(move.speed) / mean(move.speed);
  if (variation < 0.15) return bot(variation, 2);
  return variation >= 0.3 ? human(variation) : none(variation);
}

/** Inceputul si sfarsitul desenului sunt mai lente decat mijlocul. */
function startsAndEndsSlow(move) {
  if (!move || move.speed.length < 20) return none();
  const edge = Math.max(2, Math.floor(move.speed.length * 0.06));
  const ratio = mean([...move.speed.slice(0, edge), ...move.speed.slice(-edge)]) / median(move.speed);
  if (ratio > 0.9) return bot(ratio);
  return ratio < 0.7 ? human(ratio) : none(ratio);
}

/** Traseul la pasi egali de `step` px, cu momentul fiecarui pas. */
function byDistance(points, step) {
  const path = [points[0]];
  let walked = 0;
  let next = step;
  for (let i = 1; i < points.length; i += 1) {
    const [ax, ay, at] = points[i - 1];
    const [bx, by, bt] = points[i];
    const length = Math.hypot(bx - ax, by - ay);
    while (length > 0 && walked + length >= next) {
      const part = (next - walked) / length;
      path.push([ax + part * (bx - ax), ay + part * (by - ay), at + part * (bt - at)]);
      next += step;
    }
    walked += length;
  }
  return path;
}

/**
 * La un colt mana aproape se opreste, apoi porneste in alta directie. Un traseu parcurs
 * dupa formula trece prin colt cu viteza din jur.
 */
function slowsAtCorners(points) {
  const STEP = 2;
  const path = byDistance(points, STEP);
  if (path.length < 60) return none();
  const reach = Math.max(4, Math.round(path.length * 0.04));
  const speedAt = (i) => {
    const [from, to] = [Math.max(0, i - 2), Math.min(path.length - 1, i + 2)];
    const time = path[to][2] - path[from][2];
    return time > 0 ? ((to - from) * STEP) / time : null;
  };
  const turnAt = (i) => {
    const before = [path[i][0] - path[i - reach][0], path[i][1] - path[i - reach][1]];
    const after = [path[i + reach][0] - path[i][0], path[i + reach][1] - path[i][1]];
    const cos = (before[0] * after[0] + before[1] * after[1]) / (Math.hypot(...before) * Math.hypot(...after) || 1);
    return Math.acos(Math.max(-1, Math.min(1, cos)));
  };
  const speeds = path.map((_, i) => speedAt(i)).filter((speed) => speed !== null);
  if (speeds.length < 40) return none();
  const typical = median(speeds);
  const turns = path.map((_, i) => (i >= reach && i < path.length - reach ? turnAt(i) : 0));
  const slowdowns = [];
  for (let i = reach; i < path.length - reach; i += 1) {
    const around = turns.slice(i - reach, i + reach + 1);
    if (turns[i] < Math.PI / 3 || turns[i] < Math.max(...around)) continue;
    const near = [];
    for (let k = i - reach; k <= i + reach; k += 1) {
      const speed = speedAt(k);
      if (speed !== null) near.push(speed);
    }
    if (near.length > 0) slowdowns.push(Math.min(...near) / typical);
    i += reach;
  }
  if (slowdowns.length < 2) return none();
  const slowdown = median(slowdowns);
  if (slowdown > 0.7) return bot(slowdown, 2);
  return slowdown < 0.5 ? human(slowdown) : none(slowdown);
}

/**
 * Un mouse sau un trackpad trimite un eveniment doar cand cursorul chiar s-a mutat.
 * Un program care isi esantioneaza traseul la intervale fixe lasa pasi minusculi sau
 * nuli acolo unde merge incet. Degetul si creionul trimit si stand pe loc: nu se judeca.
 */
function movesWhenItReports(attempt, points) {
  if (attempt.pointerType !== 'mouse' || points.length < 30) return none();
  // fara primul si ultimul punct: apasarea si ridicarea vin si fara miscare
  let still = 0;
  for (let i = 2; i < points.length - 1; i += 1) {
    if (Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) < 0.05) still += 1;
  }
  const share = still / (points.length - 3);
  if (share > 0.05) return bot(share, 2);
  return share < 0.02 ? human(share) : none(share);
}

/** Zgomotul adaugat de un program arunca linia inainte si inapoi; mana nu poate. */
function noJitter(points) {
  let turns = 0;
  let reversals = 0;
  let last = null;
  for (let i = 1; i < points.length; i += 1) {
    const step = [points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]];
    if (Math.hypot(...step) < 1) continue;
    if (last) {
      turns += 1;
      if (step[0] * last[0] + step[1] * last[1] < 0) reversals += 1;
    }
    last = step;
  }
  if (turns < 20) return none();
  const share = reversals / turns;
  if (share > 0.12) return bot(share, 2);
  return share < 0.06 ? human(share) : none(share);
}

/**
 * O bucata lunga, perfect dreapta, e calculata: mana se abate mereu putin (la desenele
 * reale, cel putin 0.09 px pe o asemenea bucata). Exceptie: pe orizontala sau pe
 * verticala, un trackpad da chiar aceeasi coordonata la rand, deci acolo nu se judeca.
 */
function noRuler(points) {
  const moving = points.filter((point, i) => i === 0 || point[0] !== points[i - 1][0] || point[1] !== points[i - 1][1]);
  const window = 12;
  let straightest = Infinity;
  for (let i = 0; i + window <= moving.length; i += 1) {
    const [ax, ay] = moving[i];
    const [bx, by] = moving[i + window - 1];
    const chord = Math.hypot(bx - ax, by - ay);
    if (chord < 40 || Math.abs(bx - ax) < 0.5 || Math.abs(by - ay) < 0.5) continue;
    let off = 0;
    for (let k = i + 1; k < i + window - 1; k += 1) {
      off = Math.max(off, Math.abs((bx - ax) * (moving[k][1] - ay) - (by - ay) * (moving[k][0] - ax)) / chord);
    }
    straightest = Math.min(straightest, off);
  }
  if (straightest === Infinity) return none();
  return straightest < 0.02 ? bot(straightest, 2) : human(straightest);
}

/**
 * Desenul trebuie sa fie figura ceruta, nu o linie, o mazgaleala sau alta figura: seamana
 * destul cu ea, mai bine decat cu celelalte, si are colturile ei. Valoarea e avansul
 * fata de cea mai apropiata alta figura.
 */
function isTheAskedFigure(points, shape) {
  const asked = FIGURE[shape];
  const seen = asked && resemblance(points);
  if (!seen) return none();
  const rival = Math.min(...Object.keys(FIGURE).filter((other) => other !== shape).map((other) => seen[other]));
  const lead = rival / Math.max(seen[shape], 1e-9);
  const fits = seen[shape] <= asked.limit && lead >= FIGURE_LEAD && seen.stretch <= FIGURE_STRETCH
    && seen.corners >= asked.corners[0] && seen.corners <= asked.corners[1];
  return fits ? human(lead) : wrong(lead);
}

/** Cat de aproape e desenul de figura din manual, fata de limita ei: sub 1 e prea exact. */
function closeness(points, shape) {
  const distance = distanceFromIdeal(points, shape);
  return distance === null ? null : distance / IDEAL_LIMIT[shape];
}

/** O mana nu nimereste figura ideala; un program care o calculeaza, da. */
function notTheTextbookFigure(ratio) {
  if (ratio === null) return none();
  if (ratio < 1) return bot(ratio, 2);
  return ratio >= 1.25 ? human(ratio) : none(ratio);
}

/**
 * Un desen reusit i se poate intampla oricui; toate, la rand, nu. Se judeca media
 * peste cel putin trei desene.
 */
function notAllAccurate(ratios) {
  const known = ratios.filter((ratio) => ratio !== null);
  if (known.length < 3) return none();
  const typical = mean(known);
  if (typical < 1) return bot(typical, 2);
  return typical >= 1.25 ? human(typical) : none(typical);
}

/** Un dispozitiv real trimite puncte in ritmul lui, cu mici abateri: nici ceas, nici haos. */
function deviceRhythm(attempt) {
  const raw = attempt.channels?.raw;
  if (!raw || raw.length < 30) return none();
  // un ceas rotunjit la milisecunda ascunde abaterile: nu se poate judeca
  if (raw.every((time) => Number.isInteger(time))) return none();
  const gaps = cadence(raw);
  if (gaps.length < 30) return none();
  const counts = new Map();
  for (const gap of gaps) counts.set(gap, (counts.get(gap) ?? 0) + 1);
  const clockwork = Math.max(...counts.values()) / gaps.length;
  const typical = median(gaps);
  const steady = gaps.filter((gap) => Math.abs(gap - typical) <= 0.15 * typical).length / gaps.length;
  if (clockwork >= 0.95) return bot(clockwork, 2);
  // un ritm neregulat nu e dovada: unele dispozitive fara fir trimit asa
  return steady >= 0.7 ? human(steady) : none(steady);
}

/** Intervalele dintre puncte, in zecimi de milisecunda. */
const cadence = (raw) => raw.slice(1).map((time, i) => Math.round((time - raw[i]) * 10) / 10).filter((gap) => gap > 0);

/** Un eveniment real ajunge in pagina la cateva milisecunde dupa ce s-a intamplat. */
function arrivesAfterItHappens(attempt) {
  const { raw, arrival } = attempt.channels ?? {};
  if (!raw || !arrival || raw.length < 20) return none();
  const lags = raw.map((time, i) => arrival[i] - time).filter(Number.isFinite);
  if (lags.length < 20) return none();
  const early = lags.filter((lag) => lag < -5).length / lags.length;
  const typical = median(lags);
  if (early > 0.1) return bot(early, 2);
  // un ceas rotunjit la milisecunda (Safari, Firefox) nu poate arata o intarziere mica
  if ([...raw, ...arrival].every((time) => Number.isInteger(time))) return none(typical);
  // sosire in aceeasi clipa: evenimentul a fost creat de un script din pagina
  if (typical < 0.5) return bot(typical, 2);
  return typical <= 100 ? human(typical) : none(typical);
}

/** Un mouse raporteaza apasare 0.5 cat e butonul apasat si latime 1, mereu. */
function mouseIsAMouse(attempt) {
  if (attempt.pointerType !== 'mouse') return none();
  const buttons = attempt.channels?.buttons;
  const points = attempt.points.filter((point) => !Array.isArray(point));
  if (!buttons || points.length !== buttons.length) return none();
  const wrong = points.filter((point, i) =>
    (Number.isFinite(point.pressure) && point.pressure !== (buttons[i] ? 0.5 : 0))
    || (Number.isFinite(point.width) && point.width !== 1)).length;
  return wrong > 0 ? bot(wrong, 2) : human(0);
}

/**
 * Cea mai lunga pauza dintre doua puncte pana cand linia se departeaza 5 px de apasare.
 * Se masoara pauza, nu prima miscare: un clic poate zgaltai mouse-ul cu un pixel.
 */
function restAfterPress(points) {
  let rest = 0;
  for (let i = 1; i < points.length; i += 1) {
    rest = Math.max(rest, points[i][2] - points[i - 1][2]);
    if (Math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]) > 5) return rest;
  }
  return null;
}

/**
 * Apasarea si pornirea sunt doua gesturi: ca sa nimereasca punctul, mana se opreste,
 * apasa, si abia apoi porneste. La desenele reale trec peste 100 ms; un traseu generat
 * porneste in aceeasi clipa. Degetul poate ateriza din mers, deci nu se judeca.
 */
function restsAfterPressing(attempts) {
  const held = attempts.filter((attempt) => attempt.mode !== 'toggle');
  const rests = held.map((attempt) => restAfterPress(track(attempt))).filter((rest) => rest !== null);
  if (rests.length < 2) return none();
  const longest = Math.max(...rests);
  if (longest >= 80) return human(longest);
  return longest < 40 && held.every((attempt) => attempt.pointerType === 'mouse') ? bot(longest, 2) : none(longest);
}

/**
 * Omul are nevoie de timp sa porneasca. La o figura noua trebuie sa citeasca cerinta si
 * sa gaseasca punctul (in desenele reale, peste 2 s); la repetare ajunge mai putin.
 */
function reaction(attempt, index) {
  const time = attempt.reactionTime;
  if (!Number.isFinite(time)) return none();
  const [tooFast, natural] = index % PER_ROUND === 0 ? [250, 500] : [100, 200];
  if (time < tooFast) return bot(time, 2);
  return time >= natural ? human(time) : none(time);
}

/** Cursorul nu sare: pana la punct lasa un drum. Degetul nu are drum, deci nu se judeca. */
function travelsToTheDot(attempt, index, previous) {
  if (attempt.pointerType !== 'mouse' || !Array.isArray(attempt.approach)) return none();
  const steps = attempt.approach.length;
  if (index === 0) {
    // punctul nu apare niciodata sub cursor: fara niciun pas, cursorul a fost pus acolo
    if (steps < 5) return bot(steps, steps === 0 ? BOT_WEIGHT : 2);
    return steps >= 10 ? human(steps) : none(steps);
  }
  // la al doilea desen cursorul poate fi deja pe punct; conteaza doar daca a sarit
  const [endX, endY] = track(previous).at(-1);
  const [startX, startY] = track(attempt)[0];
  const jump = Math.hypot(startX - endX, startY - endY);
  if (jump > 10 && steps < 3) return bot(jump, 2);
  return steps >= 3 ? human(steps) : none(steps);
}

// ── Verificarile perechii si ale sesiunii ────────────────────────────────────

/**
 * Aceleasi momente de timp in doua desene, eventual intinse sau stranse la fel: unul e
 * celalalt redat. Si acelasi dispozitiv are acelasi ritm in toate desenele.
 */
function timestamps(attempts) {
  const timed = attempts.filter((attempt) => attempt.channels?.raw?.length >= 30);
  if (timed.length < 2) return none();
  for (let i = 0; i < timed.length; i += 1) {
    for (let k = i + 1; k < timed.length; k += 1) {
      const [a, b] = [timed[i].channels.raw, timed[k].channels.raw];
      if (a.length !== b.length || !(a.at(-1) > 0)) continue;
      const stretch = b.at(-1) / a.at(-1);
      if (a.every((time, at) => Math.abs(b[at] - time * stretch) < 0.25)) return decisive(stretch);
    }
  }
  if (timed.some((attempt) => attempt.pointerType !== timed[0].pointerType)) return none();
  const paces = timed.map((attempt) => median(cadence(attempt.channels.raw)));
  const spread = Math.max(...paces) / Math.min(...paces);
  return spread > 1.1 ? bot(spread, 2) : human(spread);
}

/**
 * Nimeni nu asteapta si nu deseneaza de patru ori la fel de mult: un program cu pauze
 * si durate fixe, da. Se judeca doar cu cel putin trei desene.
 */
function neverTheSame(attempts) {
  const spread = (values) => (Math.max(...values) - Math.min(...values)) / mean(values);
  const reactions = attempts.map((attempt) => attempt.reactionTime).filter(Number.isFinite);
  const durations = attempts.map((attempt) => { const points = track(attempt); return points.at(-1)[2] - points[0][2]; });
  if (reactions.length < 3 || durations.length < 3) return none();
  const [waits, lengths] = [spread(reactions), spread(durations)];
  if (waits < 0.05 || lengths < 0.02) return bot(Math.min(waits, lengths), 2);
  return waits >= 0.2 && lengths >= 0.05 ? human(Math.min(waits, lengths)) : none(Math.min(waits, lengths));
}

/**
 * Serverul alege punctul de pornire; pagina nu lasa desenul sa inceapa din alta parte.
 * Un desen care porneste de altundeva nu a fost facut pentru aceasta proba.
 */
function startsWhereAsked(attempt, start) {
  if (!Array.isArray(start) || !Array.isArray(attempt.board)) return none();
  const [x, y] = track(attempt)[0];
  const away = Math.hypot(x - start[0] * attempt.board[2], y - start[1] * attempt.board[3]);
  const reach = attempt.pointerType === 'touch' ? 28 : 16;
  return away > reach + 8 ? bot(away, 2) : human(away);
}

function pair(first, second) {
  const [a, b] = [signature(track(first)), signature(track(second))];
  if (!a || !b) return { echo: none(), rhythm: none() };
  const { shape, time } = difference(a, b);
  // nimeni nu se repeta la fel; un program care se copiaza, da
  // doua desene care nu prea seamana nu spun nimic: sunt oameni care repeta prost
  const echo = shape < 1e-6 && time < 1e-6 ? decisive(shape)
    : shape < 0.03 ? bot(shape, 2)
      : shape <= 0.6 ? human(shape) : none(shape);
  // acelasi ritm la sutime peste alta forma: o inregistrare peste care s-a pus zgomot.
  // La desenele reale ritmul difera cu cel putin 0.014; sub 0.007 e deja prea asemanator.
  const rhythm = time < 0.003 ? bot(time, 2) : time < 0.007 ? bot(time) : human(time);
  return { echo, rhythm };
}

function serverClock(record) {
  const { elapsedMs, claimedMs } = record;
  if (!Number.isFinite(elapsedMs)) return none();
  const lastUp = record.attempts.at(-1).times?.up;
  // nici desenele, nici tot ce povesteste pagina nu pot dura mai mult decat a vazut serverul
  if (claimedMs > elapsedMs + CLOCK_SLACK_MS) return decisive(elapsedMs - claimedMs);
  if (Number.isFinite(lastUp) && lastUp > elapsedMs + CLOCK_SLACK_MS) return decisive(elapsedMs - lastUp);
  return human(elapsedMs - claimedMs);
}

const LABELS = {
  trusted: 'Evenimentele vin de la un dispozitiv real',
  automation: 'Browserul nu e condus de un program',
  touch: 'Tipul pointerului se potrivește cu dispozitivul',
  clock: 'Timpii încap în ceasul serverului',
  replay: 'Desenele nu au mai fost văzute',
  echo: 'Desenul repetat seamănă cu primul fără să fie o copie',
  rhythm: 'Ritmul desenului repetat diferă firesc',
  timestamps: 'Niciun desen nu repetă momentele altuia',
  variety: 'Pauzele și duratele nu se repetă la fel',
  start: 'Desenul pornește din punctul cerut',
  reaction: 'Timp de reacție omenesc',
  travel: 'Cursorul a parcurs drumul până la punct',
  device: 'Punctele sosesc în ritmul unui dispozitiv real',
  arrival: 'Evenimentele ajung în pagină după ce s-au întâmplat',
  mouse: 'Datele de mouse sunt cele ale unui mouse',
  speed: 'Viteza variază de-a lungul desenului',
  rest: 'Desenul pornește și se oprește lin',
  corners: 'Mâna încetinește la colțuri',
  press: 'O clipă de răgaz între apăsare și pornire',
  jitter: 'Linia nu tremură ca un zgomot adăugat',
  still: 'Punctele apar doar când cursorul se mișcă',
  ruler: 'Nicio porțiune trasă cu rigla',
  figure: 'Desenul e figura cerută',
  ideal: 'Desenul nu e figura din manual',
  accuracy: 'Desenele nu sunt toate aproape de figura ideală',
};

/**
 * Judeca o sesiune salvata. Intoarce { verdict, score, complete, checks }, unde checks e
 * lista verificarilor: { id, label, state, value, attempt? | round? }. `attempt` e
 * numarul desenului, `round` al rundei; fara ele, verificarea e a intregii sesiuni.
 */
export function judge(record) {
  const { attempts } = record;
  const rounds = record.challenge?.rounds ?? [record.challenge ?? {}];
  const checks = [];
  const add = (id, result, where = {}) => checks.push({ id, label: LABELS[id], ...result, ...where });

  const complete = record.v >= 2 && Boolean(record.env) && attempts.length >= PER_ROUND
    && attempts.every((attempt) => attempt.channels?.raw && attempt.channels.arrival);

  add('trusted', attempts.every((attempt) => attempt.trusted) ? human(true) : decisive(false));
  if (record.env) {
    add('automation', record.env.webdriver ? decisive(true) : human(false));
    const touchWithoutScreen = record.env.maxTouchPoints === 0 && attempts.some((attempt) => attempt.pointerType === 'touch');
    add('touch', touchWithoutScreen ? decisive(0) : human(record.env.maxTouchPoints ?? null));
  }
  add('clock', serverClock(record));
  add('replay', record.replay === 'same' ? decisive('same') : record.replay === 'near' ? bot('near', 2) : human(null));
  add('timestamps', timestamps(attempts));
  add('variety', neverTheSame(attempts));
  add('press', restsAfterPressing(attempts));

  for (let round = 0; (round + 1) * PER_ROUND <= attempts.length; round += 1) {
    const { echo, rhythm } = pair(attempts[round * PER_ROUND], attempts[round * PER_ROUND + 1]);
    add('echo', echo, { round });
    add('rhythm', rhythm, { round });
  }

  const ratios = [];
  attempts.forEach((attempt, index) => {
    const points = track(attempt);
    const move = motion(points);
    const asked = rounds[Math.floor(index / PER_ROUND)] ?? {};
    const where = { attempt: index };
    const figure = isTheAskedFigure(points, asked.shape);
    add('figure', figure, where);
    // cat de exact e desenul are sens doar daca e figura ceruta
    ratios.push(figure.state === 'wrong' ? null : closeness(points, asked.shape));
    add('start', startsWhereAsked(attempt, asked.start), where);
    add('reaction', reaction(attempt, index), where);
    add('travel', travelsToTheDot(attempt, index, attempts[index - 1]), where);
    add('device', deviceRhythm(attempt), where);
    add('arrival', arrivesAfterItHappens(attempt), where);
    add('mouse', mouseIsAMouse(attempt), where);
    add('speed', speedVaries(move), where);
    add('rest', startsAndEndsSlow(move), where);
    add('corners', slowsAtCorners(points), where);
    add('jitter', noJitter(points), where);
    add('still', movesWhenItReports(attempt, points), where);
    add('ruler', noRuler(points), where);
    add('ideal', notTheTextbookFigure(ratios[index]), where);
  });
  add('accuracy', notAllAccurate(ratios));

  // greutatea fiecarei verificari, o singura data, oricate desene a picat
  const tally = new Map();
  for (const check of checks) {
    if (check.state === 'none') continue;
    const entry = tally.get(check.id) ?? { judged: 0, failed: 0, weight: 0, decisive: false };
    entry.judged += 1;
    if (check.state === 'bot') {
      entry.failed += 1;
      entry.weight = Math.max(entry.weight, check.weight);
      entry.decisive ||= Boolean(check.decisive);
    }
    tally.set(check.id, entry);
  }
  let weight = 0;
  let impossible = false;
  for (const entry of tally.values()) {
    impossible ||= entry.decisive;
    // o singura abatere din trei sau mai multe desene: indiciu slab
    weight += entry.failed === 1 && entry.judged >= 3 ? Math.min(entry.weight, 1) : entry.weight;
  }
  const passed = checks.filter((check) => check.state === 'human').length;
  const score = passed / checks.length;

  // proba cere figurile acelea: fara ele nu e trecuta, oricat de omeneasca ar fi miscarea
  const respected = checks.every((check) => check.state !== 'wrong');

  let verdict = 'unclear';
  if (impossible || weight >= BOT_WEIGHT) verdict = 'bot';
  else if (complete && respected && weight <= 1 && score >= HUMAN_SHARE) verdict = 'human';
  return { verdict, score, complete, respected, checks };
}
