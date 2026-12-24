// fall.ts: the kill. The encounter has ended and the dragon is still drawn, falling on the world's clock, so that it goes down in the killing
// blow's slow motion. Nothing steps, flies or fires, and nothing can target it.
import { DRAGON_HEARD_M } from '../audio/dragonVoice.ts';
import { bossCombat } from '../game/bossCombat.ts';
import { dragonFalls } from '../game/slowMo.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { LANDED_Y } from './flight.ts';
import { clearShots } from './shots.tsx';
import { showMark } from './GroundMarks.tsx';
import { finite, type Self } from './self.ts';

export function stepFall(d: Self) {
  const at = d.at.current, { group } = d;
  if (!at || !group) return;
  clearShots(d);
  bossCombat.active = false;
  bossCombat.move = null;
  showMark(d, null); // the blow it warned of will not come
  if (!bossCombat.dyingAt) {
    bossCombat.dyingAt = worldNow();
    useGameStore.getState().playSpatialSound?.('death:dragon', at, 1, DRAGON_HEARD_M);
  }
  const fall = dragonFalls(worldNow() - bossCombat.dyingAt), [x, y, z] = at;
  const ground = useGameStore.getState().getMobGroundLevel?.(x, z);
  const floor = finite(ground) ? ground + LANDED_Y : y;
  // It dies by its own clip (pose.ts), level and on the ground: it falls toward what is below it, never up into the air.
  group.position.set(x, y - Math.max(0, y - floor) * fall, z);
  group.rotation.x = d.lean.pitch * (1 - fall);
  group.rotation.z = d.lean.roll * (1 - fall);
}
