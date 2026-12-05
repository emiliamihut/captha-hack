// Public timing only. A fixed five-slot schedule for every digit.
export const CODE_LENGTH = 1;
export const MAX_DIGIT = 5;
export const LEAD_MS = 400;
export const PULSE_MS = 750;
export const GAP_MS = 800;
export const OBSERVE_MS = 17000;
export const WINDOW_MS = 39000;

export const PAGE_LEASE_MS = 3000;

export const RANDOM_SLOT_MS = 2300;
export const PLAYBACK_ACK_MS = OBSERVE_MS - 1000;
