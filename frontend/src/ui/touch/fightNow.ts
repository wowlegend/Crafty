// What the fight says to the buttons, asked ten times a second outside the frame loop: a foe is near, so the second button is a guard; a foe
// is open after a parry or a slipped blow, so the attack is worth more than ever.
import { useSyncExternalStore } from 'react';
import { playerFight } from '../../fight/playerFight.ts';

const ASK_MS = 100;
/** The guard stays this long after the last foe has gone out of reach, so that one at the edge does not make the button flicker. */
const LINGER_MS = 900;
let foe = false, open = false, seenAt = -Infinity;
const heard = new Set<() => void>();
let timer = 0;

function ask() {
  const near = playerFight.ready && !!playerFight.foes.target, now = performance.now();
  if (near) seenAt = now;
  const f = near || (playerFight.ready && now - seenAt < LINGER_MS), o = near && playerFight.opening;
  if (f === foe && o === open) return;
  foe = f; open = o;
  for (const tell of heard) tell();
}
function subscribe(tell: () => void) {
  heard.add(tell);
  timer ||= window.setInterval(ask, ASK_MS);
  return () => { heard.delete(tell); if (!heard.size) { clearInterval(timer); timer = 0; foe = open = false; } };
}
export const useFoeNear = () => useSyncExternalStore(subscribe, () => foe);
export const useOpening = () => useSyncExternalStore(subscribe, () => open);
