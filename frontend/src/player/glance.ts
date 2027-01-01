// glance.ts: the view turns by itself to what its player has just opened and does not see. The word at a chest is given from every side, and a boy of ten
// opened one after the other with his back to them: no lid, no light, a line at the edge of the screen (playtest, 1 Jan 2027).
import { worldNow } from '../game/worldClock.ts';
import { me } from '../net/players.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Flat } from '../types/place.ts';

/** Nearer to the middle than SEEN, radians, nothing is turned. It comes to lie PAST beside the middle, for before the middle stands the hero. */
const SEEN = 0.75, PAST = 0.38, TURNS_MS = 380;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
let asked = 0;
/** What the player's own hand turns meanwhile is added to it. */
export function glanceAt(at: Flat): void {
  const { gameCamera: eye, missionShot, reducedMotion } = useGameStore.getState(), p = me();
  if (!eye?.rotation || missionShot) return;
  const off = wrap(Math.atan2(p.x - at.x, p.z - at.z) - eye.rotation.y);
  if (Math.abs(off) < SEEN) return;
  const turn = off - Math.sign(off) * PAST, from = worldNow(), lasts = reducedMotion ? 1 : TURNS_MS, mine = ++asked; // one whom a moving view makes ill is given a cut
  let done = 0;
  const step = () => {
    if (mine !== asked) return;
    const k = Math.min(1, (worldNow() - from) / lasts), e = k * k * (3 - 2 * k);
    eye.rotation.y += turn * (e - done);
    done = e;
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
