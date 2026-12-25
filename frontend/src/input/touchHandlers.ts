/**
 * touchHandlers.js -- the dependency-injected glue between the M0 pure math and the live game.
 * The TouchControls component owns the DOM/refs; this owns the per-event effect so it unit-tests
 * with a fake camera + spy setStick (no DOM, no R3F). Game-Loop-Isolation preserved: callers
 * invoke these from raw touch listeners writing setStick / camera mutation -- never React state.
 */
import { applyLook, DEFAULT_DEADZONE, type makeTouchRouter } from './touchMath.ts';
import type { setStick } from './inputState.ts';

type Router = ReturnType<typeof makeTouchRouter>;
type Fingers = Iterable<Touch>;
type SetStick = typeof setStick;
interface Look { rotation: { x: number; y: number } }

/**
 * Apply a touchmove event's changed touches: move-zone -> the stick;
 * look-zone -> camera.rotation yaw/pitch (reusing the M0 clamp). deps = {camera,setStick,sensitivity,inverted}.
 */
// Max knob travel from the floating ring center (px) — the 64px knob in the 148px ring (~42px before it clips).
export const NUB_MAX = 42;
/** A thumb this far out runs, px: short of the ring, since nobody looks at it. */
const RUNS_PX = 26;

export function handleTouchMove(router: Pick<Router, 'onMove'>, touchList: Fingers, { camera, setStick, sensitivity = 1, inverted = false }: { camera?: Look | null; setStick: SetStick; sensitivity?: number; inverted?: boolean }): { x: number; y: number } | null {
  let nub = null; // {x,y} clamped knob offset for the move-zone touch (caller renders it; cosmetic only)
  for (const t of touchList) {
    const r = router.onMove(t);
    if (!r) continue;
    if (r.zone === 'move') {
      const len = Math.hypot(r.vecX, r.vecY), pace = len < DEFAULT_DEADZONE ? 0 : Math.min(1, 0.4 + (0.6 * (len - DEFAULT_DEADZONE)) / (RUNS_PX - DEFAULT_DEADZONE));
      setStick(pace && (r.vecX / len) * pace, pace && (-r.vecY / len) * pace);
      const k = len > NUB_MAX ? NUB_MAX / len : 1; // clamp the visual knob inside the ring
      nub = { x: r.vecX * k, y: r.vecY * k };
    } else if (camera && camera.rotation) {
      const { yaw, pitch } = applyLook(camera.rotation.y, camera.rotation.x, r.dx, r.dy, sensitivity, inverted);
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;
    }
  }
  return nub;
}

/** On touch end/cancel: if a released touch owned the MOVE zone, the walk ends. True when one did. */
export function handleTouchEnd(router: Pick<Router, 'onEnd'>, touchList: Fingers, { setStick }: { setStick: SetStick }): boolean {
  let moved = false;
  for (const t of touchList) {
    const r = router.onEnd(t);
    if (!r || r.zone !== 'move') continue;
    moved = true;
    setStick(0, 0);
  }
  return moved;
}
