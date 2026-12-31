// touchHandlers.ts: what the moves and the lifts of fingers do: the stick, and the turn of the view.
import { applyLook, DEFAULT_DEADZONE, type makeTouchRouter } from './touchMath.ts';
import type { setStick } from './inputState.ts';

type Router = ReturnType<typeof makeTouchRouter>;
type Fingers = Iterable<Touch>;
type SetStick = typeof setStick;
interface Look { rotation: { x: number; y: number } }

/** How far the drawn knob goes from the middle, px: the 64 px knob in its 148 px ring. */
export const NUB_MAX = 42;
/** A thumb this far out runs, px: short of the ring, since nobody looks at it. */
const RUNS_PX = 26;

/** Answers where the knob stands, or null where no finger of these is on the stick. */
export function handleTouchMove(router: Pick<Router, 'onMove'>, touchList: Fingers, { camera, setStick, sensitivity = 1, inverted = false }: { camera?: Look | null; setStick: SetStick; sensitivity?: number; inverted?: boolean }): { x: number; y: number } | null {
  let nub = null;
  for (const t of touchList) {
    const r = router.onMove(t);
    if (!r) continue;
    if (r.zone === 'move') {
      const len = Math.hypot(r.vecX, r.vecY), pace = len < DEFAULT_DEADZONE ? 0 : Math.min(1, 0.4 + (0.6 * (len - DEFAULT_DEADZONE)) / (RUNS_PX - DEFAULT_DEADZONE));
      setStick(pace && (r.vecX / len) * pace, pace && (-r.vecY / len) * pace);
      const k = len > NUB_MAX ? NUB_MAX / len : 1;
      nub = { x: r.vecX * k, y: r.vecY * k };
    } else if (camera) {
      const { yaw, pitch } = applyLook(camera.rotation.y, camera.rotation.x, r.dx, r.dy, sensitivity, inverted);
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;
    }
  }
  return nub;
}

/** The walk ends with the finger that led it. True when one of these did. */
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
