// touchMath.ts: what a finger's path means: which way a stick points, how far the view turns, and whose finger is whose.

/** Within this many px of where it came down a thumb walks nowhere. */
export const DEFAULT_DEADZONE = 8;

/** The four ways as a stick points at them (+x right, +y down; 1 is its full length), one or two that meet, never two opposite. */
export function joystickToMove(vecX: number, vecY: number) {
  const out = { moveF: false, moveB: false, moveL: false, moveR: false };
  if (Math.hypot(vecX, vecY) < 0.05) return out;
  // atan2(-y, x): 0=right(E), 90=up(N/forward), ±180=left(W), -90=down(S/back).
  const deg = Math.atan2(-vecY, vecX) * 180 / Math.PI;
  let s = Math.round(deg / 45);      // -4..4 (eight 45° sectors)
  if (s === -4) s = 4;               // -180° and 180° both = West
  switch (s) {
    case 0: out.moveR = true; break;                       // E
    case 1: out.moveF = true; out.moveR = true; break;     // NE
    case 2: out.moveF = true; break;                       // N
    case 3: out.moveF = true; out.moveL = true; break;     // NW
    case 4: out.moveL = true; break;                       // W
    case -3: out.moveB = true; out.moveL = true; break;    // SW
    case -2: out.moveB = true; break;                      // S
    case -1: out.moveB = true; out.moveR = true; break;    // SE
  }
  return out;
}

/** How far a pixel turns the view, radians. */
export const LOOK_BASE_SENSITIVITY = 0.002;
/** As far up or down as the view goes. */
export const MAX_PITCH = Math.PI / 2 - 0.05;

/** The view after a drag of (dx, dy) px. `inverted`: up looks down. */
export function applyLook(yaw: number, pitch: number, dx: number, dy: number, sensitivity = 1, inverted = false) {
  const k = LOOK_BASE_SENSITIVITY * sensitivity;
  const nextPitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch - dy * (inverted ? -k : k)));
  return { yaw: yaw - dx * k, pitch: nextPitch };
}

type Finger = Pick<Touch, 'identifier' | 'clientX' | 'clientY'>;
/** 'ignore' is a second finger on the left half, which neither moves nor looks. */
export type TouchZone = 'move' | 'look' | 'ignore';
export type TouchMove = { zone: 'move'; vecX: number; vecY: number } | { zone: 'look'; dx: number; dy: number };

/** Which finger does what, for as long as it is down: one that began on the left half walks, one on the right looks, whatever it crosses later. */
export function makeTouchRouter() {
  const touches = new Map<number, { zone: TouchZone; originX: number; originY: number; lastX: number; lastY: number }>(); // by identifier
  return {
    onStart(touch: Finger, viewportWidth: number) {
      // A finger that comes down with the number of one still held here is a new one: Chrome counts them from 0 each time, and the old one's lift was
      // never told, as may happen while the page is away.
      touches.delete(touch.identifier);
      // One stick at a time: a stray tap at the left must not take the walk over, nor end it as it lifts.
      let zone: TouchZone;
      if (touch.clientX < viewportWidth / 2) {
        const moveHeld = [...touches.values()].some((t) => t.zone === 'move');
        zone = moveHeld ? 'ignore' : 'move';
      } else {
        zone = 'look';
      }
      touches.set(touch.identifier, {
        zone, originX: touch.clientX, originY: touch.clientY,
        lastX: touch.clientX, lastY: touch.clientY,
      });
      return { zone };
    },
    onMove(touch: Finger): TouchMove | null {
      const t = touches.get(touch.identifier);
      if (!t) return null;
      if (t.zone === 'move') {
        return { zone: 'move', vecX: touch.clientX - t.originX, vecY: touch.clientY - t.originY };
      }
      if (t.zone === 'ignore') return null;
      const dx = touch.clientX - t.lastX, dy = touch.clientY - t.lastY;
      t.lastX = touch.clientX; t.lastY = touch.clientY;
      return { zone: 'look', dx, dy };
    },
    onEnd(touch: Pick<Touch, 'identifier'>) {
      const t = touches.get(touch.identifier);
      if (!t) return null;
      touches.delete(touch.identifier);
      return { zone: t.zone };
    },
    /** Forget every finger that is not among `down`, and say whether the stick's was one: a browser can take a finger away and
     *  tell nobody, and a stick whose thumb is long gone would run on and take no other. */
    keep(down: Iterable<Pick<Touch, 'identifier'>>) {
      const here = new Set([...down].map((t) => t.identifier));
      let stick = false;
      for (const [id, t] of touches) if (!here.has(id)) { touches.delete(id); stick ||= t.zone === 'move'; }
      return stick;
    },
  };
}
