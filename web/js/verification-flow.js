// Ordinea probelor in verificare.

const GUIDE_KEY = 'esti-uman.guided';
const CHALLENGE_ORDER = { ecou: 0, brightness: 1, haptic: 2 };

export function enterGuide() {
  sessionStorage.setItem(GUIDE_KEY, '1');
}

export const inGuide = () => sessionStorage.getItem(GUIDE_KEY) === '1';

export const orderedProbes = (session) =>
  [...session.probes].sort((a, b) => (CHALLENGE_ORDER[a.id] ?? 3) - (CHALLENGE_ORDER[b.id] ?? 3));

export function verificationStep(session) {
  if (session.verdict === 'bot') return { status: 'bot' };
  const probes = orderedProbes(session);
  const index = probes.findIndex((probe) => probe.result?.verdict !== 'human');
  if (index === -1) return { status: 'human' };
  const probe = probes[index];
  const status = probe.attemptsLeft > 0 && probe.inconclusiveAttemptsLeft > 0 ? 'pending' : 'unclear';
  return { status, index, probe };
}
