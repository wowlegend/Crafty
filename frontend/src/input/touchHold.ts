// touchHold.ts: what the touch overlay's held button needs, pure: which finger owns it, and what its rings show.

/** How long a tap holds its intent up, so a once-a-frame reader cannot miss it. */
export const TAP_HOLD_MS = 120;

/** An ability's cooldown as a remaining share in (0, 1], or null when it is ready or unknown. */
export function cooldownFraction(cd: { ready?: boolean; duration?: number; remaining?: number } | null | undefined) {
  const duration = cd?.duration ?? 0, remaining = Number(cd?.remaining);
  if (cd?.ready || !(duration > 0)) return null;
  if (!Number.isFinite(remaining) || remaining <= 0) return null;
  return Math.min(1, Math.max(0, remaining / duration));
}

/** Which finger owns a held control: the first pointer to claim it, until that same pointer frees it. */
export function makePointerClaim() {
  let held = false;
  let owner: number | undefined;
  return {
    /** True when `id` now owns the control; false while another pointer (or this one, again) already does. */
    claim(id?: number) {
      if (held) return false;
      held = true;
      owner = id;
      return true;
    },
    /** True when `id` owned it and has let go; a pointer that does not own it frees nothing. */
    free(id?: number) {
      if (!held || id !== owner) return false;
      held = false;
      owner = undefined;
      return true;
    },
    /** Forget the owner whoever it is (the hold was cancelled). True when something was held. */
    clear() {
      if (!held) return false;
      held = false;
      owner = undefined;
      return true;
    },
    isHeld: () => held,
  };
}

/**
 * A charge ring's sweep in WHOLE degrees [0, 360], or -1 when there is nothing to draw (null, undefined, NaN).
 *
 * A number and not a style, since this runs every frame: it compares without allocating, and the string it stands for is
 * looked up in CHARGE_SWEEPS, built once.
 */
export function chargeRingDeg(frac: number | null | undefined) {
  if (frac === null || frac === undefined || !Number.isFinite(frac)) return -1;
  return Math.round(Math.min(1, Math.max(0, frac)) * 360);
}

/** Every sweep a charge ring can show, indexed by chargeRingDeg: built once at load, so the tick writes a shared
 *  string and never builds one. The ring SHAPE (a mask) is static and lives on the element. */
export const CHARGE_SWEEPS = Object.freeze(Array.from({ length: 361 },
  (_, deg) => `conic-gradient(from 0deg, rgb(var(--ui-accent, 201 168 106)) ${deg}deg, transparent ${deg}deg)`));
