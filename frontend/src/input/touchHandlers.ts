/**
 * touchHandlers.js -- the dependency-injected glue between the M0 pure math and the live game.
 * The TouchControls component owns the DOM/refs; this owns the per-event effect so it unit-tests
 * with a fake camera + spy setIntent (no DOM, no R3F). Game-Loop-Isolation preserved: callers
 * invoke these from raw touch listeners writing setIntent / camera mutation -- never React state.
 */
import { joystickToMove, applyLook, type makeTouchRouter } from './touchMath.ts';
import type { setIntent } from './inputState.ts';

type Router = ReturnType<typeof makeTouchRouter>;
type Fingers = Iterable<Touch>;
type SetIntent = typeof setIntent;
interface Look { rotation: { x: number; y: number } }

export const MOVE_KEYS = ['moveF', 'moveB', 'moveL', 'moveR'] as const;

/**
 * Apply a touchmove event's changed touches: move-zone -> quantized boolean move intents;
 * look-zone -> camera.rotation yaw/pitch (reusing the M0 clamp). deps = {camera,setIntent,sensitivity}.
 */
// Max knob travel from the floating ring center (px) — the 64px knob in the 148px ring (~42px before it clips).
export const NUB_MAX = 42;

export function handleTouchMove(router: Pick<Router, 'onMove'>, touchList: Fingers, { camera, setIntent, sensitivity = 1 }: { camera?: Look | null; setIntent: SetIntent; sensitivity?: number }): { x: number; y: number } | null {
  let nub = null; // {x,y} clamped knob offset for the move-zone touch (caller renders it; cosmetic only)
  for (const t of touchList) {
    const r = router.onMove(t);
    if (!r) continue;
    if (r.zone === 'move') {
      const m = joystickToMove(r.vecX, r.vecY);
      for (const k of MOVE_KEYS) setIntent(k, m[k]); // write every key every frame (keydown/up parity)
      const len = Math.hypot(r.vecX, r.vecY);
      const k = len > NUB_MAX ? NUB_MAX / len : 1; // clamp the visual knob inside the ring
      nub = { x: r.vecX * k, y: r.vecY * k };
    } else if (camera && camera.rotation) {
      const { yaw, pitch } = applyLook(camera.rotation.y, camera.rotation.x, r.dx, r.dy, sensitivity);
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;
    }
  }
  return nub;
}

/** On touch end/cancel: if a released touch owned the MOVE zone, clear all four move intents. True when one did. */
export function handleTouchEnd(router: Pick<Router, 'onEnd'>, touchList: Fingers, { setIntent }: { setIntent: SetIntent }): boolean {
  let moved = false;
  for (const t of touchList) {
    const r = router.onEnd(t);
    if (!r || r.zone !== 'move') continue;
    moved = true;
    for (const k of MOVE_KEYS) setIntent(k, false);
  }
  return moved;
}
