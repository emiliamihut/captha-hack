// Memoria desenelor Ecou: recunoaste un desen trimis din nou, chiar mutat, marit, rotit
// sau intors in oglinda.
// Un om nu isi repeta nici forma, nici ritmul la sutime; o inregistrare redata, da.
// Memoria traieste cat serverul: dupa o repornire, desenele vechi nu mai sunt stiute.

const SAMPLES = 32;
const LIMIT = 5000;
// Pragurile sunt alese cu grija, nu masurate pe oameni: 'near' doar opreste un "human".
const SAME = 1e-6;
const NEAR_SHAPE = 0.02; // din raza medie a desenului
const NEAR_TIME = 0.01; // din durata desenului

/** Forma si ritmul unui desen, in puncte la distante egale pe traseu. */
export function signature(points) {
  const track = points.map((point) => (Array.isArray(point) ? point : [point.x, point.y, point.t]));
  const arc = [0];
  for (let i = 1; i < track.length; i += 1) {
    arc.push(arc[i - 1] + Math.hypot(track[i][0] - track[i - 1][0], track[i][1] - track[i - 1][1]));
  }
  const length = arc.at(-1);
  const duration = track.at(-1)[2] - track[0][2];
  if (!(length > 0)) return null;

  const shape = [];
  const time = [];
  let j = 0;
  for (let i = 0; i < SAMPLES; i += 1) {
    const target = (length * i) / (SAMPLES - 1);
    while (j < arc.length - 2 && arc[j + 1] < target) j += 1;
    const span = arc[j + 1] - arc[j];
    const part = span > 0 ? (target - arc[j]) / span : 0;
    const at = (k) => track[j][k] + part * (track[j + 1][k] - track[j][k]);
    shape.push([at(0), at(1)]);
    time.push(duration > 0 ? (at(2) - track[0][2]) / duration : 0);
  }

  // centrul in origine si raza medie 1: mutarea si marirea nu mai conteaza
  const centerX = shape.reduce((sum, [x]) => sum + x, 0) / SAMPLES;
  const centerY = shape.reduce((sum, [, y]) => sum + y, 0) / SAMPLES;
  const radius = Math.sqrt(shape.reduce((sum, [x, y]) => sum + (x - centerX) ** 2 + (y - centerY) ** 2, 0) / SAMPLES);
  if (!(radius > 0)) return null;
  return { shape: shape.map(([x, y]) => [(x - centerX) / radius, (y - centerY) / radius]), time };
}

/** Cat difera doua desene ca forma (dupa cea mai buna rotire) si ca ritm. */
export function difference(a, b) {
  let dot = 0;
  let cross = 0;
  let time = 0;
  for (let i = 0; i < SAMPLES; i += 1) {
    dot += a.shape[i][0] * b.shape[i][0] + a.shape[i][1] * b.shape[i][1];
    cross += a.shape[i][0] * b.shape[i][1] - a.shape[i][1] * b.shape[i][0];
    time += Math.abs(a.time[i] - b.time[i]);
  }
  return { shape: Math.sqrt(Math.max(0, 2 - (2 * Math.hypot(dot, cross)) / SAMPLES)), time: time / SAMPLES };
}

export function createReplayMemory() {
  const seen = [];
  return {
    /** 'same' = copia unui desen vechi, 'near' = aproape identic, null = desen nou. */
    match(points) {
      const fresh = signature(points);
      if (!fresh) return null;
      // rotirea nu acopera oglindirea: desenul e cautat si intors
      const mirrored = { ...fresh, shape: fresh.shape.map(([x, y]) => [-x, y]) };
      let found = null;
      for (const old of seen) {
        for (const drawn of [fresh, mirrored]) {
          const { shape, time } = difference(drawn, old);
          if (shape <= SAME && time <= SAME) return 'same';
          if (shape < NEAR_SHAPE && time < NEAR_TIME) found = 'near';
        }
      }
      return found;
    },

    remember(points) {
      const fresh = signature(points);
      if (!fresh) return;
      seen.push(fresh);
      if (seen.length > LIMIT) seen.shift();
    },
  };
}
