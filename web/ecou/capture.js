
// Limitele impuse de backend.
const MIN_POINTS = 8;
const MAX_POINTS = 5000;

// Pastreaza valorile disponibile.
function optional(value) {
  return Number.isFinite(value) ? value : null;
}

export function captureDrawing(
  canvas,
  board,
  start,
  onComplete,
  onError
) {
  let drawing = false;
  let pointerId = null;

  let points = [];
  let samples = [];

  let startTime = 0;
  let reactionTime = 0;
  let readyTime = performance.now();

  let pointerType = 'unknown';
  let trusted = true;

  let drawingRect = null;
  let limitExceeded = false;

  // Inregistreaza un singur eveniment.
  function record(event, phase) {

    if (points.length >= MAX_POINTS) {
      limitExceeded = true;
      return;
    }

    const x = event.clientX - drawingRect.left;
    const y = event.clientY - drawingRect.top;

    const t = event.timeStamp - startTime;

    trusted = trusted && event.isTrusted;

    // Formatul cerut de backend.
    points.push([x, y, t]);

    // Date suplimentare pentru analiza Emiliei.
    samples.push({
      x: x,
      y: y,
      t: t,

      eventTimeStamp: event.timeStamp,
      phase: phase,

      pointerType: event.pointerType,

      // Mouse-ul nu ofera presiune fizica reala.
      pressure: event.pointerType === 'mouse'
        ? null
        : optional(event.pressure),

      width: event.pointerType === 'mouse'
        ? null
        : optional(event.width),

      height: event.pointerType === 'mouse'
        ? null
        : optional(event.height),

      tiltX: event.pointerType === 'pen'
        ? optional(event.tiltX)
        : null,

      tiltY: event.pointerType === 'pen'
        ? optional(event.tiltY)
        : null,

      twist: event.pointerType === 'pen'
        ? optional(event.twist)
        : null,

      altitudeAngle: event.pointerType === 'pen'
        ? optional(event.altitudeAngle)
        : null,

      azimuthAngle: event.pointerType === 'pen'
        ? optional(event.azimuthAngle)
        : null,

      tangentialPressure: event.pointerType === 'pen'
        ? optional(event.tangentialPressure)
        : null,

      trusted: event.isTrusted
    });
  }

  // Inceperea desenarii.
  function pointerDown(event) {

    if (drawing || !event.isPrimary) return;
    if (event.button !== 0) return;

    event.preventDefault();

    const rect = canvas.getBoundingClientRect();

    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const startX = start[0] * rect.width;
    const startY = start[1] * rect.height;

    // Toleranta pentru apasarea punctului de start.
    const distance = Math.hypot(
      x - startX,
      y - startY
    );

    if (distance > 24) {
      onError('Pornește desenul din punctul turcoaz.');
      return;
    }

    onError(null);

    points = [];
    samples = [];

    limitExceeded = false;
    drawing = true;

    pointerId = event.pointerId;
    pointerType = event.pointerType;
    trusted = event.isTrusted;

    drawingRect = rect;

    startTime = event.timeStamp;

    reactionTime = Math.max(
      0,
      performance.now() - readyTime
    );

    canvas.setPointerCapture(pointerId);

    // Ascunde cursorul si figura.
    board.classList.add('drawing');

    record(event, 'down');
  }

  // Deplasarea pointerului.
  function pointerMove(event) {

    if (!drawing) return;
    if (event.pointerId !== pointerId) return;

    event.preventDefault();

    // Unele browsere grupeaza mai multe mostre.
    const events = event.getCoalescedEvents?.() || [];

    if (events.length > 0) {

      for (const sample of events) {
        record(sample, 'move');
      }

    } else {
      record(event, 'move');
    }
  }

  // Restabileste interfata.
  function stopDrawing() {
    drawing = false;

    board.classList.remove('drawing');

    if (
      pointerId !== null &&
      canvas.hasPointerCapture(pointerId)
    ) {
      canvas.releasePointerCapture(pointerId);
    }

    pointerId = null;
  }

  // Finalizarea desenarii.
  function pointerUp(event) {

    if (!drawing) return;
    if (event.pointerId !== pointerId) return;

    record(event, 'up');

    const duration = event.timeStamp - startTime;

    stopDrawing();

    if (limitExceeded) {
      onError('Desenul are prea multe puncte. Încearcă din nou.');
      readyTime = performance.now();
      return;
    }

    if (points.length < MIN_POINTS) {
      onError('Desenul este prea scurt. Încearcă din nou.');
      readyTime = performance.now();
      return;
    }

    const pressureObserved = samples.some(
      sample =>
        sample.phase === 'move' &&
        sample.pressure !== null &&
        sample.pressure > 0 &&
        sample.pressure !== 0.5
    );

    onComplete({
      points: points,
      pointerType: pointerType,
      trusted: trusted,

      reactionTimeMs: reactionTime,
      durationMs: duration,

      pressureObserved: pressureObserved,

      canvasWidth: drawingRect.width,
      canvasHeight: drawingRect.height,

      samples: samples
    });
  }

  // Intreruperea accidentala a desenului.
  function cancelDrawing(event) {

    if (!drawing) return;

    if (
      event &&
      event.pointerId !== undefined &&
      event.pointerId !== pointerId
    ) {
      return;
    }

    stopDrawing();

    points = [];
    samples = [];

    readyTime = performance.now();

    onError('Desenarea a fost întreruptă. Încearcă din nou.');
  }

  function cancelOnResize() {
    if (drawing) cancelDrawing();
  }

  function preventMenu(event) {
    event.preventDefault();
  }

  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('pointercancel', cancelDrawing);
  canvas.addEventListener('lostpointercapture', cancelDrawing);
  canvas.addEventListener('contextmenu', preventMenu);

  window.addEventListener('blur', cancelDrawing);
  window.addEventListener('resize', cancelOnResize);

  // Functie pentru eliminarea evenimentelor.
  return function cleanup() {
    stopDrawing();

    canvas.removeEventListener('pointerdown', pointerDown);
    canvas.removeEventListener('pointermove', pointerMove);
    canvas.removeEventListener('pointerup', pointerUp);
    canvas.removeEventListener('pointercancel', cancelDrawing);
    canvas.removeEventListener('lostpointercapture', cancelDrawing);
    canvas.removeEventListener('contextmenu', preventMenu);

    window.removeEventListener('blur', cancelDrawing);
    window.removeEventListener('resize', cancelOnResize);
  };
}
