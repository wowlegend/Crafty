// What the fight says to the buttons, asked ten times a second outside the frame loop: somebody could strike or shoot them, so the second button is a guard; a foe
// is open after a parry or a slipped blow, so the attack is worth more than ever.
import { useSyncExternalStore } from 'react';
import { playerFight } from '../../fight/playerFight.ts';
import { reshaped } from '../../powers/form.ts';
import { useGameStore } from '../../store/useGameStore.tsx';

const ASK_MS = 100;
/** The guard stays this long after the last foe has gone out of reach, so that one at the edge does not make the button flicker. */
const LINGER_MS = 900;
let foe = false, open = false, hand = true, seenAt = -Infinity;
const heard = new Set<() => void>();
let timer = 0;

function ask() {
  const near = playerFight.ready && playerFight.foes.threatens(), now = performance.now();
  if (near) seenAt = now;
  const f = near || (playerFight.ready && now - seenAt < LINGER_MS), o = near && playerFight.opening;
  const h = !f && !useGameStore.getState().beastFormActive && !reshaped();
  if (f === foe && o === open && h === hand) return;
  foe = f; open = o; hand = h;
  for (const tell of heard) tell();
}
function subscribe(tell: () => void) {
  heard.add(tell);
  timer ||= window.setInterval(ask, ASK_MS);
  return () => { heard.delete(tell); if (!heard.size) { clearInterval(timer); timer = 0; foe = open = false; hand = true; } };
}
export const useFoeNear = () => useSyncExternalStore(subscribe, () => foe);
/** The hand has something to do: nobody is to be guarded against, and it is a hand and no paw. */
export const useHand = () => useSyncExternalStore(subscribe, () => hand);
export const useOpening = () => useSyncExternalStore(subscribe, () => open);
