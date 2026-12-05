// Tiparul probei haptice, comun pentru server, telefon si helperul de trackpad.
// Timpii vin din testele pe trackpad: 130 ms vibratie, 250 ms pauza.

export const CODE_LENGTH = 4;
export const MAX_DIGIT = 5;

export const LEAD_MS = 1500; // pauza inainte de primul puls: omul se pregateste, motorul porneste
export const PULSE_MS = 130;
export const GAP_MS = 250;
export const ANSWER_MS = 10_000; // timp de raspuns dupa cea mai lunga cifra

/** Cat dureaza redarea unei cifre, de la primire pana la sfarsitul ultimului puls. */
export function playMs(digit) {
  return LEAD_MS + digit * PULSE_MS + (digit - 1) * GAP_MS;
}

// Aceeasi fereastra pentru orice cifra: durata ei nu spune nimic despre cod.
export const WINDOW_MS = playMs(MAX_DIGIT) + ANSWER_MS;

/**
 * Tiparul pentru navigator.vibrate: [vibratie, pauza, vibratie, ...] in ms.
 * Primul element e 0, ca redarea sa inceapa cu pauza de pregatire.
 */
export function digitPattern(digit) {
  const pattern = [0, LEAD_MS];
  for (let pulse = 0; pulse < digit; pulse += 1) {
    if (pulse > 0) pattern.push(GAP_MS);
    pattern.push(PULSE_MS);
  }
  return pattern;
}
