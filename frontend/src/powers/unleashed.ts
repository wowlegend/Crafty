// unleashed.ts: a great blow was held for with the blade alight, and what burned in it goes on over the ground ahead: fire runs along it and stays, frost
// comes up out of it, lightning walks down it, and the void draws it in.
import { worldNow } from '../game/worldClock.ts';
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { bladeBurns } from './caster.ts';
import { inOpen, lightUp } from './deeds.ts';
import type { Cast } from './elements.ts';
import { floorAt } from './spells.ts';
import { later, lay, show } from './stage.ts';
import { sound } from './weight.ts';

/** Metres from one step of it to the next, and ms: it runs on just behind the cut that goes ahead of the blade (fight/edge.ts), which would burst out of a body
 *  what this had put there. */
const STEP_M = 1.35, STEP_MS = 96, BEHIND_MS = 40;
/** What whoever it comes up under takes in of it, held to the last: as much as of the spell itself. The cut throws them off the ground that is left burning. */
const TAKES: Readonly<Record<Cast, number>> = { fire: 1, frost: 0.6, storm: 1, void: 1 };
const STEPS: Readonly<Record<Cast, (at: Point, k: number, full: boolean, from: Point) => void>> = {
  fire(at, k, full) {
    show('burst', 'fire', { ...at, y: at.y + 0.35 }, 420, 0.55 + 0.2 * k); show('ring', 'fire', at, 460, 1.1 + 0.3 * k);
    if (full) lay('fire', at, 0.75, 1700, 'player');
  },
  frost(at, k, full) {
    show(full ? 'spike' : 'burst', 'frost', at, 620, 0.7 + 0.25 * k); show('ring', 'frost', at, 640, 1.2 + 0.3 * k);
    if (full) lay('frost', at, 0.8, 2200, 'player');
  },
  storm(at, k, _full, from) { show('bolt', 'storm', from, 260, 0.45 + 0.2 * k, { ...at, y: at.y + 0.1 }); show('ring', 'storm', at, 380, 1.1 + 0.35 * k); show('burst', 'storm', { ...at, y: at.y + 0.2 }, 260, 0.5); },
  void(at, k, full) { show('ring', 'void', at, 560, 1.2 + 0.35 * k); show(full ? 'implode' : 'burst', 'void', { ...at, y: at.y + 0.7 }, 380, 0.8 + 0.3 * k); },
};
const SOUNDS = { fire: 'ignite', frost: 'freeze', storm: 'zap', void: 'rune' } as const;
let last = 0;
/** `held`: how far it had come, 1 to 3; `at` where the hero's soles are, going `way`. */
export function unleashed(held: number, at: Point, way: { x: number; z: number }) {
  const el = bladeBurns(), now = worldNow();
  if (!el || held < 2 || now - last < 200) return;
  last = now;
  const met = new Set<Mob>();
  let from: Point = { x: at.x + way.x * 0.9, y: at.y + 1.2, z: at.z + way.z * 0.9 }, y = at.y;
  for (let i = 1; i <= held + 1; i++) {
    const x = at.x + way.x * (0.7 + i * STEP_M), z = at.z + way.z * (0.7 + i * STEP_M), g = floorAt(x, z, y + 0.9);
    if (g === null || Math.abs(g - y) > 1.4) break; // over an edge, or into a wall
    y = g;
    const to: Point = { x, y: g + 0.04, z }, was = from;
    later(BEHIND_MS + (i - 1) * STEP_MS, () => {
      STEPS[el](to, i / (held + 1), held === 3, was);
      if (held === 3) for (const e of inOpen({ x, y: g + 0.9, z }, 1.1, 2)) if (!met.has(e)) { met.add(e); lightUp(e, el, 'player', TAKES[el]); }
    });
    from = { ...to, y: g + 0.3 };
  }
  sound(SOUNDS[el], at, 0.8, 25);
}
