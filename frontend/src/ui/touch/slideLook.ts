// A thumb that is held down on a button turns the view by sliding, as one on the open glass does: a great blow, a breath of fire or a raised
// shield is aimed while it is held.
import { applyLook } from '../../input/touchMath.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { REST_PX } from './fightPad.ts';

/** Turns the view by so many pixels of a thumb's way. */
export function turnBy(dx: number, dy: number) {
  const { gameCamera, lookSensitivity, invertTouch } = useGameStore.getState(), turn = gameCamera?.rotation;
  if (!turn) return;
  const { yaw, pitch } = applyLook(turn.y, turn.x, dx, dy, lookSensitivity, invertTouch);
  turn.y = yaw; turn.x = pitch;
}

type Touched = { pointerId: number; clientX: number; clientY: number; buttons: number };
/** One button's. It rests at first, or a tap that trembles would miss what it was for. */
export function slideLook() {
  let id = NaN, x = 0, y = 0, goes = false;
  return {
    down(e: Touched) { id = e.pointerId; x = e.clientX; y = e.clientY; goes = false; },
    move(e: Touched) {
      const dx = e.clientX - x, dy = e.clientY - y;
      if (e.pointerId !== id || !e.buttons || !goes && Math.hypot(dx, dy) < REST_PX) return;
      if (goes) turnBy(dx, dy);
      goes = true; x = e.clientX; y = e.clientY;
    },
  };
}
