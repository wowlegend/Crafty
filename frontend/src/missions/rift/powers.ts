// powers.ts — what the Rift's own boons do in the fight, on the player's own browser: the ones no relic has. The battle
// powers' numbers go to the store's `riftPowers`, which the relics read (game/relics.ts wornPower).
import type { GameState } from '../../store/gameState.ts';
import type { Mob } from '../../ecs/entity.ts';
import type { Point } from '../../types/place.ts';
import type { RiftPowers } from '../../game/relics.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { GameMethods } from '../../GameMethods.ts';
import { worldNow } from '../../game/worldClock.ts';
import { freezeMob } from '../../game/frost.ts';
import { playerBlow } from '../../utils/combat.js';
import { reached, show } from '../../arms/armsWorld.ts';
import { startCataclysm } from '../../arms/cataclysm.ts';
import { stagger } from '../../arms/strike.ts';
import { isHostile } from '../../combat/targeting.ts';
import { boonNumber, chainTo, frostSecs, held, hide, holeKills, meteorSecs, might, type BoonId, type Boons } from './boons.ts';

const CHAIN_M = 9, FROST_M = 7, REACH_M = 24;

/** What the relics and the blows read of the boons held. */
export function powersOf(b: Boons): RiftPowers {
  const out: RiftPowers = { might: might(held(b, 'might')), hide: hide(held(b, 'hide')) };
  for (const id of ['storm', 'burst', 'blood', 'echo', 'winter', 'thorns', 'blades'] as const) if (held(b, id)) out[id] = boonNumber(id, held(b, id));
  for (const id of ['blizzard', 'bladestorm', 'bloodthorn'] as const) if (held(b, id)) out[id] = 1;
  return out;
}

const flat = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const foes = (p: Point, r: number) => [...reached(p.x, p.y, p.z, r, 6)].filter((e) => isHostile(e));

/** Held up in the middle of a fight: everything near is thrown off its feet. */
export function risen(p: Point) {
  startCataclysm('burning', { x: p.x, y: p.y - 0.8, z: p.z });
  for (const e of foes(p, 8)) stagger(e, 1600);
}

export function makeRiftPowers() {
  let meteorAt = 0, frostAt = 0, kills = 0, blows = 0;
  const state = (): GameState => useGameStore.getState();
  return {
    reset() { meteorAt = 0; frostAt = 0; kills = 0; blows = 0; },
    /** One taken: what runs on a clock begins now, so it is seen at once. */
    took(id: BoonId) {
      const t = worldNow();
      if (id === 'meteor' || id === 'firestorm') meteorAt = t + 1500;
      if (id === 'frost') frostAt = t + 1500;
    },
    /** Every frame of a fight, from the player's own place. */
    step(b: Boons, p: Point) {
      const t = worldNow();
      if (held(b, 'meteor') && t > meteorAt) {
        const near = foes(p, REACH_M).sort((x, y) => y.health - x.health);
        if (near.length) {
          meteorAt = t + meteorSecs(held(b, 'meteor')) * 1000;
          for (const e of near.slice(0, held(b, 'firestorm') ? 3 : 1)) startCataclysm('burning', { x: e.position.x, y: e.position.y - 0.4, z: e.position.z });
        }
      }
      if (held(b, 'frost') && t > frostAt && foes(p, FROST_M).length) {
        frostAt = t + frostSecs(held(b, 'frost')) * 1000;
        show('nova', 900, { x: p.x, y: p.y - 0.8, z: p.z, r: FROST_M });
        state().playSpatialSound?.('freeze', [p.x, p.y, p.z], 1.4, 40);
        for (const e of foes(p, FROST_M)) freezeMob(e, t, 1800);
      }
    },
    /** A blow of the player's own landed on `e`. */
    blow(b: Boons, e: Mob) {
      if (!held(b, 'chain') || ++blows % 3) return;
      const near = foes(e.position, CHAIN_M).filter((o) => o !== e).sort((x, y) => flat(x.position, e.position) - flat(y.position, e.position)).slice(0, chainTo(held(b, 'chain')));
      const hurt = Math.round(playerBlow(state()) * 0.8);
      for (const o of near) {
        show('bolt', 260, { x: e.position.x, y: e.position.y + 0.9, z: e.position.z, tx: o.position.x, ty: o.position.y + 0.9, tz: o.position.z, wide: 0.1, seed: Math.random() });
        GameMethods.damageMob?.(o.id, hurt, 'lightning', 'player-dot', false);
        if (o.health > 0) stagger(o, 350);
      }
      if (near.length) state().playSpatialSound?.('zap', [e.position.x, e.position.y, e.position.z], 1.2, 30);
    },
    killed(b: Boons, e: Mob) {
      if (!held(b, 'hole') || ++kills % holeKills(held(b, 'hole'))) return;
      startCataclysm('resonant', { x: e.position.x, y: e.position.y, z: e.position.z });
    },
    rise: risen,
  };
}
