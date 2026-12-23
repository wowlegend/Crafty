// formRefusal.ts — what a refused beast form costs: nothing. The roar's commit asks whether the form has room before the
// bar is spent (game/formFit.js formHasRoom), but the swap itself runs on a later frame, after React's activeBeastForm
// effect, and a block placed in between can take the room (enterFormFitted then refuses). That refusal spent the bar and
// left the transform camera pulled back for its whole 1.2 s window (round-2 static review F4).

import type { GameState } from '../store/gameState.ts';
import { TRANSFORM_CAM_SEC, type TransformCam } from './transformCam.ts';

/** Cut a running transform camera to its return (the roar released early, or its form refused). */
export function cutTransformCam(tc: TransformCam | null | undefined) {
  if (!tc || !tc.active) return;
  // A view already held behind the body (W3-A B1) returns from where it is; a reveal jumps to its own return.
  if (tc.phase === 'held') { tc.phase = 'return'; tc.back = 0; return; }
  if (tc.phase === 'return') return;
  tc.t = Math.max(tc.t, 0.78 * TRANSFORM_CAM_SEC);
}

/**
 * The frame's form swap refused: end the form, give back the roar's price when the roar paid for this form, cut the
 * reveal, and tell the player. `paid` is what the roar spent for this form (0 for a form nothing paid for).
 */
export function refuseFormSwap(st: Pick<GameState, 'exitBeastForm' | 'gainEmber'>, { paid, transformCam, notify }: { paid: number; transformCam: TransformCam | null; notify: (reason: 'no-room') => void }) {
  st.exitBeastForm();
  if (paid > 0) st.gainEmber(paid);
  cutTransformCam(transformCam);
  notify('no-room');
}
