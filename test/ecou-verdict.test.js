import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createReplayMemory } from '../server/ecou-replay.js';
import { judge } from '../server/ecou-verdict.js';
import { humanSession } from './helpers.js';

/** Sesiunea salvata de server pentru desenele unui om adevarat: doua figuri, patru desene. */
async function human(shapes = ['circle', 'star']) {
  const { payload, elapsedMs, rounds } = await humanSession(undefined, shapes);
  const claimedMs = payload.attempts.reduce((sum, { points }) => sum + points.at(-1).t - points[0].t, 0);
  return structuredClone({ ...payload, challenge: { rounds }, replay: null, elapsedMs, claimedMs });
}

const failed = (outcome) => outcome.checks.filter((check) => check.state === 'bot').map((check) => check.id);

/** Zgomot determinist, ca testele sa dea mereu acelasi rezultat. */
function noise(seed = 7) {
  let state = seed;
  const uniform = () => { state = (state * 1664525 + 1013904223) % 4294967296; return state / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(uniform() + 1e-12)) * Math.cos(2 * Math.PI * uniform());
}

const BOARD = [500, 300, 480, 300];

/**
 * Un desen calculat, trimis cu toate campurile unei pagini reale: un punct la 8.3 ms,
 * cursor adus pana la punct, timp de reactie omenesc. `path(u)` da punctul la u din [0, 1].
 */
function drawn(path, { duration = 1800, origin = 0, reaction = 1200, warp = (u) => u, wobble = () => 0 } = {}) {
  const times = [];
  for (let time = 0; time < duration; time += 8.3 + (times.length % 3 === 0 ? 0.1 : 0)) times.push(+time.toFixed(1));
  const points = times.map((t, index) => {
    const [x, y] = path(warp(t / duration));
    const last = index === times.length - 1;
    return {
      x: +(x + wobble()).toFixed(3), y: +(y + wobble()).toFixed(3), t,
      type: index === 0 ? 'pointerdown' : last ? 'pointerup' : 'pointermove',
      pressure: last ? 0 : 0.5, width: 1, height: 1, tiltX: 0, tiltY: 0,
    };
  });
  const [first] = points;
  return {
    points, pointerType: 'mouse', trusted: true, reactionTime: reaction, duration: times.at(-1), mode: 'hold',
    channels: { raw: times, arrival: times.map((t, index) => +(t + 4 + (index % 5)).toFixed(1)), buttons: times.map((_, index) => (index === times.length - 1 ? 0 : 1)) },
    board: BOARD, dot: path(0),
    times: { ready: origin, down: origin + reaction, up: origin + reaction + times.at(-1) },
    approach: Array.from({ length: 40 }, (_, index) => [first.x - 3 * (39 - index), first.y + 2 * (39 - index), -(39 - index) * 8.3 - 150, 0]),
    approachType: 'mouse', misses: [], discarded: { cancel: 0, short: 0 }, extraPointers: 0,
  };
}

/**
 * O sesiune de patru desene calculate: `figures` sunt doua { shape, path }, iar
 * `styles[i]` spune cum e trasat desenul i.
 */
async function machine(figures, styles = []) {
  const { env } = await human();
  const attempts = [];
  let origin = 0;
  for (let index = 0; index < 4; index += 1) {
    const { path } = figures[Math.floor(index / 2)];
    // pauze si durate diferite, ca un program care se fereste de repetare
    const attempt = drawn(path, { origin, reaction: [2600, 900, 3100, 700][index], duration: [1800, 1650, 2100, 1900][index], ...styles[index] });
    attempts.push(attempt);
    origin = attempt.times.up + 20;
  }
  return {
    v: 2, env, attempts, replay: null,
    challenge: { rounds: figures.map(({ shape, path }) => ({ shape, start: [path(0)[0] / BOARD[2], path(0)[1] / BOARD[3]] })) },
    elapsedMs: origin + 300, claimedMs: attempts.reduce((sum, attempt) => sum + attempt.duration, 0),
  };
}

const circle = (radius = 60, [x, y] = [160, 150]) => (u) => [x - radius + radius * Math.cos(2 * Math.PI * u), y + radius * Math.sin(2 * Math.PI * u)];
/** O stea din cinci linii drepte. */
function star(u) {
  const corner = (k) => { const angle = -Math.PI / 2 + (k * 4 * Math.PI) / 5; return [260 + 70 * Math.cos(angle), 170 + 70 * Math.sin(angle)]; };
  const at = Math.min(4.9999, u * 5);
  const [from, to] = [corner(Math.floor(at)), corner(Math.floor(at) + 1)];
  const part = at - Math.floor(at);
  return [from[0] + part * (to[0] - from[0]), from[1] + part * (to[1] - from[1])];
}
const FIGURES = [{ shape: 'circle', path: circle() }, { shape: 'star', path: star }];
const ease = (u) => u * u * (3 - 2 * u);
const all = (style) => [style, style, style, style];

test('verdict: patru desene ale unui om adevărat sunt „human”, în orice ordine a figurilor', async () => {
  for (const shapes of [['circle', 'star'], ['star', 'circle']]) {
    const outcome = judge(await human(shapes));
    assert.equal(outcome.verdict, 'human', `${shapes}: ${failed(outcome)}`);
    assert.deepEqual(failed(outcome), []);
    // fiecare desen si fiecare figura au verificarile lor
    assert.deepEqual(outcome.checks.filter((check) => check.id === 'speed').map((check) => check.attempt), [0, 1, 2, 3]);
    assert.deepEqual(outcome.checks.filter((check) => check.id === 'echo').map((check) => check.round), [0, 1]);
  }
});

test('verdict: o înregistrare fără datele de urmărire nu ajunge la „human”', async () => {
  const record = await human();
  for (const attempt of record.attempts) delete attempt.channels;
  assert.equal(judge(record).verdict, 'unclear');
});

test('verdict: cine repetă prost figura rămâne om', async () => {
  // a doua oara deseneaza figura ceruta, dar in oglinda: nu seamana cu prima si totusi
  // nu e semn de program
  const record = await human();
  for (const index of [1, 3]) {
    const [start] = record.attempts[index].points;
    const middle = start.x;
    record.attempts[index].points.forEach((point) => { point.x = 2 * middle - point.x; });
  }
  const outcome = judge(record);
  assert.deepEqual(outcome.checks.filter((check) => check.id === 'echo').map((check) => check.state), ['none', 'none']);
  assert.deepEqual(outcome.checks.filter((check) => check.id === 'figure').map((check) => check.state), ['human', 'human', 'human', 'human']);
  assert.equal(outcome.verdict, 'human');
});

test('verdict: imposibilitățile dau singure „bot”, în oricare dintre desene', async () => {
  const cases = {
    trusted: (record) => { record.attempts[3].trusted = false; },
    automation: (record) => { record.env.webdriver = true; },
    touch: (record) => { record.attempts[2].pointerType = 'touch'; },
    clock: (record) => { record.elapsedMs = 1000; },
    replay: (record) => { record.replay = 'same'; },
    // al treilea desen e primul, redat peste alta figura: aceleasi momente, alta forma
    timestamps: (record) => {
      const wobble = noise();
      const [first, , third] = record.attempts;
      const [dx, dy] = [third.dot[0] - first.dot[0], third.dot[1] - first.dot[1]];
      record.attempts[2] = { ...structuredClone(first), dot: third.dot, points: first.points.map((point) => ({ ...point, x: point.x + dx + wobble(), y: point.y + dy + wobble() })) };
    },
  };
  for (const [id, change] of Object.entries(cases)) {
    const record = await human();
    change(record);
    const outcome = judge(record);
    assert.equal(outcome.verdict, 'bot', id);
    assert.ok(outcome.checks.some((check) => check.id === id && check.decisive), id);
  }

  // redat mai repede si deformat lin: tot aceleasi momente, doar stranse
  const record = await human();
  const second = structuredClone(record.attempts[0]);
  second.points.forEach((point, index) => { point.x += 6 * Math.sin(index / 20); point.t = +(point.t * 0.8).toFixed(1); });
  second.channels.raw = second.channels.raw.map((time) => +(time * 0.8).toFixed(1));
  second.channels.arrival = second.channels.arrival.map((time) => +(time * 0.8).toFixed(1));
  record.attempts[1] = second;
  assert.ok(judge(record).checks.some((check) => check.id === 'timestamps' && check.decisive));
});

test('verdict: desenele calculate sunt „bot”, chiar cu greșeli adăugate', async () => {
  // figurile perfecte, cu viteza egala
  const perfect = judge(await machine(FIGURES));
  assert.equal(perfect.verdict, 'bot');
  for (const id of ['speed', 'ideal', 'accuracy', 'corners', 'press', 'rest']) assert.ok(failed(perfect).includes(id), id);

  // "greseli" adaugate ca zgomot: linia sare inainte si inapoi, cum o mana nu poate
  const wobble = noise();
  const noisy = judge(await machine(FIGURES, all({ wobble: () => 1.5 * wobble() })));
  assert.equal(noisy.verdict, 'bot');
  assert.ok(failed(noisy).includes('jitter'));

  // pornire si oprire line, dar colturile stelei sunt trecute cu viteza din jur
  const eased = judge(await machine(FIGURES, all({ warp: ease })));
  assert.equal(eased.verdict, 'bot');
  assert.ok(failed(eased).includes('corners'));

  // cursorul apare direct pe punct si porneste fara timp de gandire
  const teleported = await machine(FIGURES, all({ warp: ease, reaction: 40 }));
  for (const attempt of teleported.attempts) attempt.approach = [];
  const outcome = judge(teleported);
  assert.equal(outcome.verdict, 'bot');
  for (const id of ['travel', 'reaction']) assert.ok(failed(outcome).includes(id), id);
});

test('verdict: aceeași pauză și aceeași durată la toate desenele e semn de program', async () => {
  const fixed = judge(await machine(FIGURES, all({ warp: ease, reaction: 1200, duration: 1800 })));
  assert.ok(failed(fixed).includes('variety'));
  // desenele unui om nu au cum: pauzele difera mult intre figura noua si repetare
  const outcome = judge(await human());
  assert.equal(outcome.checks.find((check) => check.id === 'variety').state, 'human');
});

test('verdict: figura „din manual” e semn de program; un singur desen reușit, nu', async () => {
  // desenele unui om stau departe de figura ideala, fiecare in parte si toate la un loc
  const real = judge(await human());
  assert.deepEqual(real.checks.filter((check) => check.id === 'ideal').map((check) => check.state), ['human', 'human', 'human', 'human']);
  assert.equal(real.checks.find((check) => check.id === 'accuracy').state, 'human');

  // figuri calculate, usor deformate si trasate cu viteza schimbatoare: tot prea exacte
  const bend = (path) => (u) => { const [x, y] = path(u); return [x + 2 * Math.sin(5 * u), y + 2 * Math.cos(3 * u) - 2]; };
  const figures = FIGURES.map(({ shape, path }) => ({ shape, path: bend(path) }));
  const drawn = judge(await machine(figures, all({ warp: ease })));
  assert.equal(failed(drawn).filter((id) => id === 'ideal').length, 4);
  assert.ok(failed(drawn).includes('accuracy'));
  assert.equal(drawn.verdict, 'bot');

  // omului ii iese o data un cerc ca la carte, cu miscarea lui: indiciu slab, ramane om
  const lucky = await human();
  const { points } = lucky.attempts[0];
  const [start] = points;
  const walked = [0];
  for (let i = 1; i < points.length; i += 1) walked.push(walked[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  const radius = walked.at(-1) / (2 * Math.PI);
  // acelasi drum parcurs in acelasi timp, dar pe un cerc exact, pornind din acelasi loc
  const circled = walked.map((length) => (2 * Math.PI * length) / walked.at(-1))
    .map((angle) => [start.x + radius - radius * Math.cos(angle), start.y + radius * Math.sin(angle)]);
  points.forEach((point, index) => { [point.x, point.y] = circled[index]; });
  const outcome = judge(lucky);
  assert.deepEqual(failed(outcome), ['ideal']);
  assert.equal(outcome.verdict, 'human');

});

test('verdict: desenul trebuie să fie figura cerută', async () => {
  const figures = (outcome) => outcome.checks.filter((check) => check.id === 'figure').map((check) => check.state);

  // oricare doua figuri, desenate de un om: recunoscute toate
  for (const shapes of [['circle', 'star'], ['heart', 'circle'], ['star', 'heart']]) {
    const outcome = judge(await human(shapes));
    assert.deepEqual(figures(outcome), ['human', 'human', 'human', 'human'], shapes.join());
    assert.equal(outcome.verdict, 'human', shapes.join());
  }

  // un om care a desenat intentionat altceva: o bucla si o linie in loc de inima, cercuri
  // in loc de stea. Miscarea e omeneasca, dar proba nu e facuta.
  const record = JSON.parse(await readFile(new URL('./fixtures/ecou-wrong-figures.json', import.meta.url), 'utf8'));
  const careless = judge({ ...record, replay: null });
  assert.deepEqual(figures(careless), ['wrong', 'wrong', 'wrong', 'wrong']);
  assert.deepEqual(failed(careless), []);
  assert.equal(careless.respected, false);
  assert.equal(careless.verdict, 'unclear');

  // figurile cerute, dar pe dos: steaua unde s-a cerut cerc si invers
  const swapped = await human();
  swapped.challenge.rounds.reverse();
  for (const [index, round] of swapped.challenge.rounds.entries()) round.start = (await human()).challenge.rounds[index].start;
  assert.deepEqual(figures(judge(swapped)), ['wrong', 'wrong', 'wrong', 'wrong']);
  assert.equal(judge(swapped).verdict, 'unclear');

  // un singur desen gresit ajunge: aceeasi miscare, dar pe alt traseu decat o stea
  const routes = {
    line: (u) => [u * 180, u * 30],
    zigzag: (u) => [u * 180, 60 * Math.abs(((u * 6) % 2) - 1)],
    'two loops': (u) => [60 - 60 * Math.cos(4 * Math.PI * u), 60 * Math.sin(4 * Math.PI * u)],
    spiral: (u) => [(1 - u) * 80 * Math.cos(6 * Math.PI * u) - 80, (1 - u) * 80 * Math.sin(6 * Math.PI * u)],
    square: (u) => { const side = Math.min(3, Math.floor(u * 4)); const part = u * 4 - side; return [[part, 0], [1, part], [1 - part, 1], [0, 1 - part]][side].map((v) => v * 120); },
  };
  for (const [name, route] of Object.entries(routes)) {
    const session = await human();
    const { points } = session.attempts[2];
    const [start] = points.map(({ x, y }) => [x, y]);
    const walked = [0];
    for (let i = 1; i < points.length; i += 1) walked.push(walked[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
    points.forEach((point, index) => {
      const [x, y] = route(walked[index] / walked.at(-1));
      [point.x, point.y] = [start[0] + x - route(0)[0], start[1] + y - route(0)[1]];
    });
    const outcome = judge(session);
    assert.deepEqual(figures(outcome), ['human', 'human', 'wrong', 'human'], name);
    assert.notEqual(outcome.verdict, 'human', name);
  }
});

test('verdict: desenele trebuie să pornească din punctele alese de server', async () => {
  // desene facute pentru alta proba: figura a doua porneste din alt loc decat s-a cerut
  const record = await human();
  record.challenge.rounds[1].start = [0.9, 0.9];
  const outcome = judge(record);
  assert.deepEqual(outcome.checks.filter((check) => check.id === 'start').map((check) => check.state), ['human', 'human', 'bot', 'bot']);
  assert.notEqual(outcome.verdict, 'human');
});

test('verdict: o abatere la un singur desen e indiciu slab; la toate, nu mai e „human”', async () => {
  /** Un dispozitiv care ar trimite puncte la intervale perfect egale. */
  const clockwork = (attempt) => {
    const { raw, arrival } = attempt.channels;
    attempt.channels.arrival = raw.map((_, index) => index * 8.5 + (arrival[index] - raw[index]));
    attempt.channels.raw = raw.map((_, index) => index * 8.5);
  };

  const once = await human();
  clockwork(once.attempts[2]);
  assert.deepEqual(failed(judge(once)), ['device']);
  assert.equal(judge(once).verdict, 'human');

  // aceeasi ciudatenie la toate desenele conteaza o singura data: nu ajunge singura la "bot"
  const always = await human();
  always.attempts.forEach(clockwork);
  const outcome = judge(always);
  assert.deepEqual(failed(outcome), ['device', 'device', 'device', 'device']);
  assert.equal(outcome.verdict, 'unclear');
});

test('memoria desenelor: recunoaște un desen mutat, mărit, rotit sau întors în oglindă', async () => {
  const { attempts } = await human();
  const memory = createReplayMemory();
  assert.equal(memory.match(attempts[0].points), null);
  memory.remember(attempts[0].points);

  const [cos, sin] = [Math.cos(0.7), Math.sin(0.7)];
  const turned = attempts[0].points.map((point) => ({ ...point, x: 30 + 2 * (point.x * cos - point.y * sin), y: 5 + 2 * (point.x * sin + point.y * cos) }));
  const mirrored = attempts[0].points.map((point) => ({ ...point, x: 400 - point.x }));
  assert.equal(memory.match(turned), 'same');
  assert.equal(memory.match(mirrored), 'same');
  // alt desen al aceluiasi om, la aceeasi figura: nu e o redare
  assert.equal(memory.match(attempts[1].points), null);
  assert.equal(memory.match(attempts[2].points), null);
});

test('verdict: sesiunea automată care a trecut cândva drept om e acum „bot”', async () => {
  // o sesiune reala, condusa de un program prin browser, cu evenimente de incredere;
  // inainte de verificarea figurii ideale primise "human"
  const record = JSON.parse(await readFile(new URL('./fixtures/ecou-automated.json', import.meta.url), 'utf8'));
  const outcome = judge({ ...record, replay: null });
  assert.equal(outcome.verdict, 'bot');
  assert.equal(failed(outcome).filter((id) => id === 'ideal').length, 4);
  assert.ok(failed(outcome).includes('accuracy'));
});
