// Inregistrarea pointerului pentru Ecou. Nu atinge interfata: anunta prin callback-uri.
// Valorile pleaca asa cum le da browserul; ce lipseste ramane null, nu se inventeaza.
//
// O incercare:
//   points        [{ x, y, t, type, pressure, width, height, tiltX, tiltY }], t de la apasare
//   channels      coloane aliniate cu points; o coloana fara date lipseste
//                 raw = timpul necorectat, arrival = cand a ajuns in pagina,
//                 frame = al catelea eveniment livrat (mai multe puncte pot veni odata)
//   board, dot    [left, top, width, height] si centrul punctului de start, in px CSS
//   times         { ready, down, up }, in ms de la afisarea probei
//   approach      [[x, y, t, buttons]] inainte de apasare; t e negativ, fata de apasare
//   misses        [[dx, dy, t]] apasari pe langa punct
//   discarded     { cancel, short } desene aruncate inaintea acestuia
//   mode          'hold' = tinut apasat; 'toggle' = un clic porneste, al doilea opreste.
//                 In 'toggle' punctele sunt doar miscarile dintre cele doua clicuri, cu t
//                 de la prima miscare; times.click = [apasat, eliberat] si times.stop spun
//                 cand au fost clicurile.
//
// finish() intoarce restul sesiunii: env, timeline [[tip, t]] si motion
// [[t, ax, ay, az, gx, gy, gz, alpha, beta, gamma]] (a = fara gravitatie, g = cu).

const MIN_POINTS = 8;
const MAX_POINTS = 5000;
// cat de departe de punct poate cadea apasarea: degetul acopera mai mult decat cursorul
const START_RADIUS = { touch: 28, other: 16 };
const MAX_STROKE_MS = 20_000;
const CLICK_MS = 400;
const CLICK_PX = 4;
const PEN_GUARD_MS = 1000;
const APPROACH_MAX = 600;
const MOTION_MAX = 1500;
const TIMELINE_MAX = 200;
const MISSES_MAX = 20;
const FRAMES = 240;

const EVENT_CHANNELS = [
  'buttons', 'movementX', 'movementY', 'screenX', 'screenY',
  'twist', 'tangentialPressure', 'altitudeAngle', 'azimuthAngle',
];

// Sub rezolutia oricarui senzor; doar scurteaza JSON-ul.
const round = (value, digits = 3) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);

const media = (query) => matchMedia(query).matches;

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return round(sorted[Math.floor(sorted.length / 2)]);
}

let motionPermission;

/** iPhone-ul cere acordul pentru senzorii de miscare, si doar dintr-un clic. */
export async function askMotion() {
  const ask = globalThis.DeviceMotionEvent?.requestPermission;
  if (typeof ask !== 'function' || motionPermission === 'granted') return;
  try {
    motionPermission = await ask.call(DeviceMotionEvent);
  } catch {
    motionPermission = 'error';
  }
}

/**
 * Porneste inregistrarea pe `board`. Desenul incepe doar din `dot`.
 *   onDrawing(true|false, mod)   a inceput sau s-a oprit un desen; mod e 'hold' sau 'toggle'
 *   onRejected(motiv)       'cancel', 'short' sau 'long': desenul nu se pune
 *   onAttempt(incercare)    un desen terminat
 */
export function startCapture(board, dot, { onDrawing, onRejected, onAttempt }) {
  const controller = new AbortController();
  const { signal } = controller;
  const origin = performance.now();
  const timeline = [];
  const frameGaps = [];
  let motion = [];
  let approach = [];
  let approachType = null;
  let misses = [];
  let discarded = { cancel: 0, short: 0 };
  let readyAt = origin;
  let lastPenAt = -Infinity;
  let stroke;

  function mark(type) {
    const repeated = timeline.at(-1)?.[0] === type && (type === 'scroll' || type === 'resize');
    if (!repeated && timeline.length < TIMELINE_MAX) timeline.push([type, round(performance.now() - origin)]);
  }

  function record(event, type, arrival) {
    const { bounds, startedAt, points, channels } = stroke;
    const elapsed = event.timeStamp - startedAt;
    points.push({
      x: round(event.clientX - bounds.left),
      y: round(event.clientY - bounds.top),
      // serverul cere timp crescator; cel necorectat ramane in channels.raw
      t: Math.max(points.at(-1)?.t ?? 0, round(elapsed)),
      type,
      pressure: round(event.pressure, 5),
      width: round(event.width),
      height: round(event.height),
      tiltX: event.tiltX,
      tiltY: event.tiltY,
    });
    channels.raw.push(round(elapsed));
    channels.arrival.push(arrival);
    channels.frame.push(stroke.frames);
    for (const key of EVENT_CHANNELS) channels[key].push(round(event[key], 4));
    stroke.trusted &&= event.isTrusted;
  }

  /** Un eveniment livrat poate aduce mai multe puncte (cele adunate intre doua cadre). */
  function deliver(event, type) {
    const coalesced = type === 'pointermove' ? event.getCoalescedEvents?.() : null;
    const samples = coalesced?.length ? coalesced : [event];
    // in 'toggle' desenul incepe la prima miscare de dupa clic
    stroke.startedAt ??= samples[0].timeStamp;
    const arrival = round(performance.now() - stroke.startedAt);
    for (const sample of samples) {
      if (type === 'pointermove' && stroke.points.length >= MAX_POINTS - 1) {
        stroke.truncated = true;
        break;
      }
      record(sample, type, arrival);
    }
    stroke.frames += 1;
  }

  function abort(reason = 'cancel') {
    if (!stroke) return;
    const { id, timer } = stroke;
    stroke = undefined;
    clearTimeout(timer);
    approach = [];
    discarded.cancel += 1;
    if (board.hasPointerCapture(id)) board.releasePointerCapture(id);
    onDrawing(false);
    onRejected(reason);
  }

  /** Desenul s-a incheiat: il da mai departe sau il arunca daca e prea scurt. */
  function complete() {
    const done = stroke;
    stroke = undefined;
    clearTimeout(done.timer);
    onDrawing(false);

    const { points } = done;
    const moved = points.some((point) => point.x !== points[0].x || point.y !== points[0].y);
    if (points.length < MIN_POINTS || !moved) {
      discarded.short += 1;
      onRejected('short');
      return;
    }
    const down = round(done.startedAt - origin);
    const attempt = {
      points,
      pointerType: done.pointerType,
      trusted: done.trusted,
      reactionTime: done.reactionTime,
      duration: points.at(-1).t,
      mode: done.mode,
      channels: Object.fromEntries(
        Object.entries(done.channels).filter(([, column]) => column.some((value) => value !== null)),
      ),
      board: done.board,
      dot: done.dot,
      times: {
        ready: done.ready,
        down,
        up: round(down + points.at(-1).t),
        ...(done.click ? { click: done.click, stop: done.stop } : {}),
      },
      approach: done.approach,
      approachType: done.approachType,
      misses,
      discarded,
      extraPointers: done.extraPointers,
    };
    if (done.truncated) attempt.truncated = true;
    misses = [];
    discarded = { cancel: 0, short: 0 };
    onAttempt(attempt);
  }

  /** Un clic scurt pe punct, fara miscare: cu mouse-ul sau trackpadul se poate desena si asa. */
  function isClick({ pointerType, points }) {
    const [first] = points;
    return pointerType === 'mouse' && points.at(-1).t < CLICK_MS
      && points.every((point) => Math.hypot(point.x - first.x, point.y - first.y) <= CLICK_PX);
  }

  const listen = (target, type, handler, options) =>
    target.addEventListener(type, handler, { signal, ...options });

  listen(board, 'pointerdown', (event) => {
    if (stroke) {
      stroke.extraPointers += 1;
      return;
    }
    if (!event.isPrimary || event.button !== 0) return;
    // palma asezata pe ecran langa creion nu porneste desenul
    if (event.pointerType === 'touch' && event.timeStamp - lastPenAt < PEN_GUARD_MS) return;
    const bounds = board.getBoundingClientRect();
    const marker = dot.getBoundingClientRect();
    const center = [marker.left + marker.width / 2, marker.top + marker.height / 2];
    const dx = event.clientX - center[0];
    const dy = event.clientY - center[1];
    if (Math.hypot(dx, dy) > (START_RADIUS[event.pointerType] ?? START_RADIUS.other)) {
      if (misses.length < MISSES_MAX) misses.push([round(dx), round(dy), round(event.timeStamp - origin)]);
      return;
    }
    event.preventDefault();
    board.setPointerCapture(event.pointerId);
    stroke = {
      id: event.pointerId,
      mode: 'hold',
      // un desen care nu se mai termina (cursorul e ascuns) e oprit de aici
      timer: setTimeout(() => {
        mark('long');
        abort('long');
      }, MAX_STROKE_MS),
      bounds,
      startedAt: event.timeStamp,
      points: [],
      channels: Object.fromEntries(['raw', 'arrival', 'frame', ...EVENT_CHANNELS].map((key) => [key, []])),
      frames: 0,
      trusted: true,
      truncated: false,
      extraPointers: 0,
      pointerType: event.pointerType || 'unknown',
      reactionTime: round(Math.max(0, event.timeStamp - readyAt)),
      board: [bounds.left, bounds.top, bounds.width, bounds.height].map((value) => round(value)),
      dot: [round(center[0] - bounds.left), round(center[1] - bounds.top)],
      ready: round(readyAt - origin),
      approach: approach.slice(-APPROACH_MAX).map(([x, y, t, buttons]) =>
        [round(x - bounds.left), round(y - bounds.top), round(t - event.timeStamp), buttons]),
      approachType,
    };
    approach = [];
    onDrawing(true, 'hold');
    deliver(event, 'pointerdown');
  });

  listen(board, 'pointerup', (event) => {
    if (event.pointerId !== stroke?.id) return;
    deliver(event, 'pointerup');
    if (isClick(stroke)) {
      // clicul doar porneste desenul: punctele incep de la prima miscare, altfel pauza
      // de dupa clic ar arata ca o intrerupere a inregistrarii
      stroke.click = [round(stroke.startedAt - origin), round(event.timeStamp - origin)];
      stroke.mode = 'toggle';
      stroke.startedAt = undefined;
      stroke.points = [];
      for (const column of Object.values(stroke.channels)) column.length = 0;
      stroke.frames = 0;
      onDrawing(true, 'toggle');
      return;
    }
    complete();
  });

  // in 'toggle', urmatorul clic opreste desenul, oriunde ar cadea
  listen(window, 'pointerdown', (event) => {
    if (stroke?.mode !== 'toggle' || event.pointerId !== stroke.id) return;
    event.stopPropagation();
    event.preventDefault();
    stroke.trusted &&= event.isTrusted;
    stroke.stop = round(event.timeStamp - origin);
    complete();
    // clicul de oprire nu trebuie sa apese si ce se afla sub cursorul ascuns
    const swallow = (click) => {
      click.stopPropagation();
      click.preventDefault();
    };
    window.addEventListener('click', swallow, { capture: true, once: true, signal });
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 500);
  }, { capture: true });

  for (const type of ['pointercancel', 'lostpointercapture']) {
    listen(board, type, (event) => {
      if (event.pointerId !== stroke?.id) return;
      // dupa clicul de pornire, captura se pierde firesc
      if (type === 'lostpointercapture' && stroke.mode === 'toggle') return;
      mark(type);
      abort();
    });
  }

  // apasarea lunga pe telefon ar deschide meniul peste desen
  listen(board, 'contextmenu', (event) => {
    event.preventDefault();
    mark('contextmenu');
  });

  // miscarile desenului (ajung aici si cele prinse de panza), iar intre desene
  // drumul pana la punct
  listen(window, 'pointermove', (event) => {
    if (event.pointerType === 'pen') lastPenAt = event.timeStamp;
    if (stroke) {
      if (event.pointerId === stroke.id) deliver(event, 'pointermove');
      return;
    }
    approachType = event.pointerType || 'unknown';
    const samples = event.getCoalescedEvents?.();
    for (const sample of samples?.length ? samples : [event]) {
      approach.push([sample.clientX, sample.clientY, sample.timeStamp, sample.buttons]);
    }
    if (approach.length > 2 * APPROACH_MAX) approach = approach.slice(-APPROACH_MAX);
  }, { passive: true });

  // un desen prins de o fereastra ascunsa sau redimensionata nu mai e masurat corect
  listen(document, 'visibilitychange', () => {
    mark(document.hidden ? 'hidden' : 'visible');
    if (document.hidden) abort();
  });
  listen(window, 'resize', () => {
    mark('resize');
    abort();
  });
  listen(window, 'blur', () => mark('blur'));
  listen(window, 'focus', () => mark('focus'));
  listen(window, 'scroll', () => mark('scroll'), { passive: true, capture: true });

  listen(window, 'devicemotion', (event) => {
    const a = event.acceleration;
    const g = event.accelerationIncludingGravity;
    const r = event.rotationRate;
    const values = [a?.x, a?.y, a?.z, g?.x, g?.y, g?.z, r?.alpha, r?.beta, r?.gamma].map((value) => round(value, 4));
    if (values.every((value) => value === null)) return;
    motion.push([round(event.timeStamp - origin), ...values]);
    if (motion.length > 2 * MOTION_MAX) motion = motion.slice(-MOTION_MAX);
  }, { passive: true });

  // cateva cadre ajung pentru ritmul ecranului
  let lastFrame;
  requestAnimationFrame(function frame(now) {
    if (signal.aborted) return;
    if (lastFrame !== undefined) frameGaps.push(now - lastFrame);
    lastFrame = now;
    if (frameGaps.length < FRAMES) requestAnimationFrame(frame);
  });

  // 'none' = voie era, dar n-a venit nimic (un calculator fara senzori)
  function motionState() {
    if (motion.length > 0) return 'on';
    if (typeof DeviceMotionEvent === 'undefined') return 'unsupported';
    return motionPermission === 'denied' || motionPermission === 'error' ? motionPermission : 'none';
  }

  return {
    /** Indemnul e pe ecran: de aici se masoara timpul de reactie. */
    ready() {
      const called = performance.now();
      readyAt = called;
      // textul apare abia la cadrul urmator
      requestAnimationFrame((now) => {
        if (readyAt === called) readyAt = Math.max(called, now);
      });
    },

    /** Opreste inregistrarea si intoarce datele sesiunii. */
    finish() {
      controller.abort();
      return {
        v: 2,
        env: {
          dpr: devicePixelRatio,
          scale: round(globalThis.visualViewport?.scale),
          viewport: [innerWidth, innerHeight],
          screen: [screen.width, screen.height],
          maxTouchPoints: navigator.maxTouchPoints,
          pointer: media('(pointer: fine)') ? 'fine' : media('(pointer: coarse)') ? 'coarse' : 'none',
          anyFine: media('(any-pointer: fine)'),
          anyCoarse: media('(any-pointer: coarse)'),
          hover: media('(hover: hover)'),
          coalesced: typeof globalThis.PointerEvent?.prototype.getCoalescedEvents === 'function',
          secure: isSecureContext,
          webdriver: navigator.webdriver === true,
          frameMs: median(frameGaps),
          motion: motionState(),
        },
        timeline,
        motion: motion.slice(-MOTION_MAX),
      };
    },
  };
}
