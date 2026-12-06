// Desenul fata de figurile ideale (cerc, inima, stea), in doua feluri:
//   distanceFromIdeal  cat de exact e desenul; o mana nu nimereste figura din manual
//   resemblance        cu care figura seamana, ca sa stim daca s-a desenat ce s-a cerut

const SAMPLES = 64;
const TURN_DEG = 4;

/** `count` puncte la distante egale de-a lungul traseului. */
function resample(points, count = SAMPLES) {
  const arc = [0];
  for (let i = 1; i < points.length; i += 1) {
    arc.push(arc[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const length = arc.at(-1);
  if (!(length > 0)) return null;
  const out = [];
  let j = 0;
  for (let i = 0; i < count; i += 1) {
    const target = (length * i) / (count - 1);
    while (j < arc.length - 2 && arc[j + 1] < target) j += 1;
    const part = (target - arc[j]) / (arc[j + 1] - arc[j] || 1);
    out.push([points[j][0] + part * (points[j + 1][0] - points[j][0]), points[j][1] + part * (points[j + 1][1] - points[j][1])]);
  }
  return out;
}

/** Centrul in origine si raza medie 1: pozitia si marimea nu mai conteaza. */
function normalize(points) {
  const centerX = points.reduce((sum, [x]) => sum + x, 0) / points.length;
  const centerY = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
  const radius = Math.sqrt(points.reduce((sum, [x, y]) => sum + (x - centerX) ** 2 + (y - centerY) ** 2, 0) / points.length);
  return radius > 0 ? points.map(([x, y]) => [(x - centerX) / radius, (y - centerY) / radius]) : null;
}

const curve = (at, steps = 1000) => Array.from({ length: steps + 1 }, (_, i) => at((i / steps) * 2 * Math.PI));
const corners = (count, radiusOf, turn) =>
  Array.from({ length: count + 1 }, (_, k) => {
    const angle = -Math.PI / 2 + k * turn;
    return [radiusOf(k) * Math.cos(angle), radiusOf(k) * Math.sin(angle)];
  });

// Steaua are doua feluri de a fi desenata dintr-o miscare: cu linii care se taie sau pe contur.
const OUTLINES = {
  circle: [curve((t) => [Math.cos(t), Math.sin(t)])],
  heart: [curve((t) => [16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))])],
  star: [
    corners(5, () => 1, (4 * Math.PI) / 5),
    corners(10, (k) => (k % 2 ? 0.45 : 1), Math.PI / 5),
  ],
};

/** Fiecare figura ideala, in toate rotirile, si in oglinda: calculate o singura data. */
const poses = new Map();
function posesOf(shape) {
  if (!poses.has(shape)) {
    const all = [];
    for (const outline of OUTLINES[shape]) {
      const ideal = normalize(resample(outline));
      for (const flip of [1, -1]) {
        for (let degrees = 0; degrees < 360; degrees += TURN_DEG) {
          const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
          all.push(ideal.map(([x, y]) => [flip * x * cos - y * sin, flip * x * sin + y * cos]));
        }
      }
    }
    poses.set(shape, all);
  }
  return poses.get(shape);
}

/** Distanta medie de la punctele lui `from` pana la cel mai apropiat punct din `to`. */
function reach(from, to) {
  let total = 0;
  for (const [x, y] of from) {
    let nearest = Infinity;
    for (const [otherX, otherY] of to) nearest = Math.min(nearest, (x - otherX) ** 2 + (y - otherY) ** 2);
    total += Math.sqrt(nearest);
  }
  return total / from.length;
}

/**
 * Distanta dintre desen si figura ideala, in raze medii ale figurii: 0 = figura din
 * manual. Nu conteaza unde, cat de mare, in ce directie sau din ce colt a fost desenata.
 * Intoarce null pentru o figura necunoscuta sau un desen fara lungime.
 */
export function distanceFromIdeal(points, shape) {
  if (!OUTLINES[shape]) return null;
  const sampled = resample(points);
  const drawn = sampled && normalize(sampled);
  if (!drawn) return null;
  let best = Infinity;
  for (const ideal of posesOf(shape)) best = Math.min(best, (reach(drawn, ideal) + reach(ideal, drawn)) / 2);
  return best;
}

// --- Ce figura e? ---
// Aici conteaza si ordinea in care a fost trasa linia: o mazgaleala poate trece aproape
// de toate punctele unei stele, dar nu le parcurge ca o stea.

// Omul nu inchide mereu figura si uneori trece putin peste capat.
const COVERAGE = [0.8, 0.9, 1, 1.1];
const STARTS = 48;
const RING = 480;
// O figura turtita mai mult de atat nu mai e indreptata.
const MAX_STRETCH = 4;
const CORNER_SPAN = 2;
const CORNER_DEG = 80;

/** Imprastierea punctelor: centrul, axa pe care sunt cele mai intinse si cat de tare. */
function spread(points) {
  const centerX = points.reduce((sum, [x]) => sum + x, 0) / points.length;
  const centerY = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
  let [xx, yy, xy] = [0, 0, 0];
  for (const [x, y] of points) {
    xx += (x - centerX) ** 2;
    yy += (y - centerY) ** 2;
    xy += (x - centerX) * (y - centerY);
  }
  const [half, tilt] = [(xx + yy) / 2, Math.hypot((xx - yy) / 2, xy)];
  return { centerX, centerY, major: half + tilt, minor: Math.max(0, half - tilt), angle: Math.atan2(2 * xy, xx - yy) / 2 };
}

/**
 * Aduce traseul la aceeasi intindere pe ambele axe si la marimea 1: un oval devine cerc,
 * o inima lata devine o inima obisnuita. Pozitia, marimea si turtirea nu mai conteaza.
 */
function level(points) {
  const { centerX, centerY, major, minor, angle } = spread(points);
  if (!(major > 0)) return null;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const along = 1 / Math.sqrt(major);
  const across = 1 / Math.sqrt(Math.max(minor, major / MAX_STRETCH ** 2));
  const out = points.map(([x, y]) => [((x - centerX) * cos + (y - centerY) * sin) * along, ((y - centerY) * cos - (x - centerX) * sin) * across]);
  const size = Math.sqrt(out.reduce((sum, [x, y]) => sum + x * x + y * y, 0));
  return out.map(([x, y]) => [x / size, y / size]);
}

/** Fiecare figura, pornita din orice loc, in ambele sensuri, inchisa mai mult sau mai putin. */
const routes = new Map();
function routesOf(shape) {
  if (!routes.has(shape)) {
    const all = [];
    for (const outline of OUTLINES[shape]) {
      const ring = resample(outline, RING + 1).slice(0, RING);
      for (const coverage of COVERAGE) {
        for (let start = 0; start < STARTS; start += 1) {
          const from = Math.round((start * RING) / STARTS);
          const route = level(resample(Array.from({ length: Math.round(coverage * RING) + 1 }, (_, i) => ring[(from + i) % RING])));
          all.push(route, route.map(([x, y]) => [-x, y]));
        }
      }
    }
    routes.set(shape, all);
  }
  return routes.get(shape);
}

/** Cate colturi ascutite are traseul: locuri in care linia isi schimba brusc directia. */
function sharpCorners(path) {
  const turns = [];
  for (let i = CORNER_SPAN; i < path.length - CORNER_SPAN; i += 1) {
    const before = Math.atan2(path[i][1] - path[i - CORNER_SPAN][1], path[i][0] - path[i - CORNER_SPAN][0]);
    const after = Math.atan2(path[i + CORNER_SPAN][1] - path[i][1], path[i + CORNER_SPAN][0] - path[i][0]);
    turns.push(Math.abs(Math.atan2(Math.sin(after - before), Math.cos(after - before))) * (180 / Math.PI));
  }
  // un colt e varful unei intoarceri, nu fiecare punct din ea
  return turns.filter((turn, i) => turn >= CORNER_DEG && turns.every((other, k) =>
    Math.abs(k - i) > CORNER_SPAN || other < turn || (other === turn && k >= i))).length;
}

/**
 * Cat de bine seamana desenul cu fiecare figura, urmarind linia de la un capat la altul:
 * 0 = aceeasi figura, 1 = nimic in comun. Nu conteaza unde, cat de mare, cat de turtita,
 * in ce sens sau din ce punct al figurii a fost desenata.
 * Intoarce { circle, heart, star, corners, stretch } sau null pentru un desen fara lungime.
 */
export function resemblance(points) {
  const path = resample(points);
  const drawn = path && level(path);
  if (!drawn) return null;
  const { major, minor } = spread(path);
  const result = { corners: sharpCorners(path), stretch: minor > 0 ? Math.sqrt(major / minor) : Infinity };
  for (const shape of Object.keys(OUTLINES)) {
    let best = 0;
    for (const route of routesOf(shape)) {
      // cea mai buna rotire are forma inchisa: produsul celor doua trasee ca numere complexe
      let [real, imaginary] = [0, 0];
      for (let i = 0; i < SAMPLES; i += 1) {
        real += drawn[i][0] * route[i][0] + drawn[i][1] * route[i][1];
        imaginary += drawn[i][1] * route[i][0] - drawn[i][0] * route[i][1];
      }
      best = Math.max(best, real * real + imaginary * imaginary);
    }
    result[shape] = Math.sqrt(Math.max(0, 1 - best));
  }
  return result;
}
