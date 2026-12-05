// Folosit și de server, și de pagini (servit la /shared/verdict.js).

/** Verdictele pe care le poate da o probă. */
export const VERDICTS = ['human', 'unclear', 'bot'];

/** Textul afișat pentru fiecare verdict. „pending” apare doar la nivel de sesiune. */
export const LABELS = {
  human: 'Pare om',
  unclear: 'Neclar',
  bot: 'Pare automat',
  pending: 'În așteptare',
};

/**
 * Verdictul sesiunii, din verdictele probelor terminate.
 *
 * Regula de pornire: un „bot” decide; altfel ajunge un singur „human”.
 * E o decizie de produs, nu una tehnică: schimbați-o aici.
 */
export function combineVerdicts(verdicts) {
  if (verdicts.length === 0) return 'pending';
  if (verdicts.includes('bot')) return 'bot';
  if (verdicts.includes('human')) return 'human';
  return 'unclear';
}
