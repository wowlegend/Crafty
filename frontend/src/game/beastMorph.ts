// beastMorph.ts: how a beast form looks as it comes: a glow that grows while the roar is held, a flash that hides the swap of bodies, and the
// beast popping into being. By seconds since; render/BeastAvatar.tsx keeps the clock.
export const MORPH_SEC = 0.55; // the beast's entrance
export const BURST_SEC = 0.18; // the flash

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
// Past 1 and back: the pop.
function easeOutBack(t: number) {
  const c1 = 1.70158, c3 = c1 + 1;
  const x = clamp01(t) - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
}

/** The beast's size, half to a little over to whole, and its extra glow as it fades. */
export function morphEntrance(elapsed: number): { scale: number; flash: number } {
  if (elapsed >= MORPH_SEC) return { scale: 1, flash: 0 };
  const p = clamp01(elapsed / MORPH_SEC);
  return { scale: 0.5 + 0.5 * easeOutBack(p), flash: 1 - p };
}

/** The flash: it grows, fades and is gone. */
export function burstFlash(elapsed: number): { active: boolean; scale: number; opacity: number } {
  if (elapsed >= BURST_SEC) return { active: false, scale: 0, opacity: 0 };
  const p = clamp01(elapsed / BURST_SEC);
  return { active: true, scale: 0.5 + p * 2.5, opacity: 1 - p };
}

/** The glow of the held roar. */
export function chargeGlow(chargeProgress: number): { scale: number; intensity: number } {
  const p = clamp01(chargeProgress);
  return { scale: 0.3 + 0.7 * p, intensity: p };
}
