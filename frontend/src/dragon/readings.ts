// readings.ts: what a spec reads of the fight (tests/e2e/coop.spec.js), in a build that carries the test bridge: the record, where the dragon is, the
// mark a windup shows, the fireballs in flight and where the last ones burst.
import { registerTestHook } from '../devtest/testBridge.ts';
import { bossCombat } from '../game/bossCombat.ts';
import { worldNow } from '../game/worldClock.ts';
import type { Self } from './self.ts';

/** While the dragon is mounted. */
export function readDragon(d: Self) {
  if (!import.meta.env.DEV) return undefined;
  registerTestHook('readDragon', () => {
    const r = bossCombat, { mesh: m, shape } = d.shown;
    return {
      active: r.active, health: r.health, move: r.move, windupUntil: r.windupUntil, castUntil: r.castUntil,
      staggerUntil: r.staggerUntil, knockdownUntil: r.knockdownUntil, immuneUntil: r.immuneUntil, heavyChain: r.heavyChain,
      airborne: r.airborne, pinned: r.pinned, position: { ...r.position }, now: worldNow(),
      aim: { x: r.aimX, y: r.aimY, z: r.aimZ, heading: r.aimHeading },
      facing: d.group ? d.group.rotation.y : null,
      stance: r.stance, strike: r.strike, strain: r.strain,
      decal: m && m.visible ? { shape, radius: m.scale.x, opacity: m.material.opacity, colour: `#${m.material.color.getHexString()}`, at: m.position.toArray() } : null,
      fireballs: d.balls.all.map((f) => ({ at: { ...f.flight.at }, left: f.flight.left })),
      bursts: { count: d.bursts.count, log: d.bursts.log.slice() },
    };
  });
  return () => registerTestHook('readDragon', () => null);
}
