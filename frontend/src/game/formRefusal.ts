// formRefusal.ts: a beast form that finds no room costs nothing. The roar asks first (game/formFit.ts formHasRoom), but the body changes a frame
// later, and a block set down between the two can take the room.
import type { GameState } from '../store/gameState.ts';
import { TRANSFORM_CAM_SEC, type TransformCam } from './transformCam.ts';

/** Cut a running transform camera to its return (the roar released early, or its form refused). */
export function cutTransformCam(tc: TransformCam) {
  if (!tc.active) return;
  // A view already behind the body goes back from where it is; one still on its way out jumps to its return.
  if (tc.phase === 'held') { tc.phase = 'return'; tc.back = 0; return; }
  if (tc.phase === 'return') return;
  tc.t = Math.max(tc.t, 0.78 * TRANSFORM_CAM_SEC);
}

/** The change was refused: the form ends, what the roar `paid` is given back, the camera returns and the player is told. */
export function refuseFormSwap(st: Pick<GameState, 'exitBeastForm' | 'gainEmber'>, { paid, transformCam, notify }: { paid: number; transformCam: TransformCam; notify: (reason: 'no-room') => void }) {
  st.exitBeastForm();
  if (paid > 0) st.gainEmber(paid);
  cutTransformCam(transformCam);
  notify('no-room');
}
