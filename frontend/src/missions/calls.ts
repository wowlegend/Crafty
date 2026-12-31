// calls.ts: how a mission first reaches the player: a card, wherever they are, in a moment with nothing trying to eat them.
import type { Mob } from '../ecs/entity.ts';
import { isHostile } from '../combat/targeting.ts';
import { players } from '../net/players.js';
import { useGameStore } from '../store/useGameStore.tsx';
import { PIECES } from '../game/story.ts';
import type { Flat } from '../types/place.ts';
import type { MissionId } from './types.ts';

type Piece = (typeof PIECES)[number];

/** A monster this near anyone is a fight, metres; and how long after one the world is quiet again. */
const LOUD_M = 22;
const HUSH_MS = 6000;

/** Listens for the moment to speak: `ready` once `due` has stood for `ms` of play and the last fight round any of `near` is over. The world
 *  runs behind the title too, where nobody would hear. */
export function makeEar(now: () => number, mobs: () => Iterable<Mob>, near: () => readonly Flat[] = players) {
  let since: number | null = null, loud = -Infinity;
  return {
    ready(due: boolean, ms: number): boolean {
      if (!due || !useGameStore.getState().gameStarted) return false;
      since ??= now();
      if (useGameStore.getState().riftPowers) loud = now(); // up on the Lantern Road or in the Rift there is another story to tell
      const all = near();
      for (const e of mobs()) {
        if (e.health > 0 && isHostile(e) && all.some((p) => Math.hypot(p.x - e.position.x, p.z - e.position.z) < LOUD_M)) { loud = now(); break; }
      }
      return now() - since > ms && now() - loud > HUSH_MS;
    },
    reset() { since = null; loud = -Infinity; },
  };
}

export const announce = (id: MissionId, setState: (patch: object) => void, at: number) =>
  setState({ missionCard: { id: `mission.${id}.heard`, title: `mission.${id}.title`, text: `mission.${id}.heard`, over: 'mission.new', vars: { n: PIECES.indexOf(id as Piece) + 1 }, at } });
