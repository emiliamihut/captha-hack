import { randomInt } from 'node:crypto';
import { MAX_DIGIT, LEAD_MS, PULSE_MS, GAP_MS, RANDOM_SLOT_MS } from '../../shared/brightness.js';

// Local only. The timing draws do not depend on the secret count.
export function makeSchedule(digit) {
  if (!Number.isInteger(digit) || digit < 1 || digit > MAX_DIGIT) throw new RangeError('Invalid brightness count');
  const order = Array.from({length: MAX_DIGIT}, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const selected = new Set(order.slice(0, digit));
  const slots = Array.from({length: MAX_DIGIT}, (_, i) => ({
    start: LEAD_MS + i * RANDOM_SLOT_MS + randomInt(0, 451),
    duration: PULSE_MS + randomInt(0, 201),
    active: selected.has(i),
  }));
  return {slots, end: LEAD_MS + MAX_DIGIT * RANDOM_SLOT_MS, minGap: GAP_MS};
}
