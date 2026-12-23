// bladeBooks.ts: what the game does for a blow the player's own blade landed (fight/playerFight.ts): the damage of the weapon in hand with
// the wearer's strength and luck behind it, the weapon's art on whom it met, and, once a swing, all that it reaches that is no monster.
import type { RefObject } from 'react';
import type { RapierRigidBody } from '@react-three/rapier';
import type { Mob } from '../ecs/entity.ts';
import { playerFight, type Books } from '../fight/playerFight.ts';
import { isStaggered } from '../game/perfectDodge.ts';
import { getWeaponBaseDamage } from '../game/equipment.js';
import { weaponMoves } from '../game/weapons.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { solveMeleeDamage } from '../utils/combat.js';
import { bladeMeets, bladeSwings, landNova, type Stance, type Strike } from './strike.ts';

/** The blow as the game's strike has it. `share` is of the weapon's own damage. */
function strikeOf(heavy: boolean, last: boolean): Strike {
  const st = useGameStore.getState(), moves = weaponMoves(st.equipment?.weapon);
  const { damage, isCrit } = solveMeleeDamage(st.getEffectiveAttributes?.() ?? { strength: 10, agility: 10 }, getWeaponBaseDamage(st.equipment?.weapon, st.weaponTemper));
  return { moves, shape: moves.shapes[last ? moves.steps : 1], heavy: heavy ? moves.heavy : null, dealt: damage, isCrit, sparkType: 'physical', last: true };
}

export function damageBy(body: RefObject<RapierRigidBody | null>, wallAt: Stance['wallAt']): Books {
  return {
    hurt(e: Mob, share, blow) {
      const reeled = isStaggered(e, worldNow()), s = strikeOf(share >= 2, share > 1.3);
      const landed = bladeMeets(s, e, Math.round(s.dealt * share), blow.force > 2);
      if (!landed) return null;
      if (!(e.health > 0)) return 'killed';
      return !reeled && isStaggered(e, worldNow()) ? 'broke' : null;
    },
    swung(move, heavy, light) {
      const st = useGameStore.getState(), camera = st.gameCamera;
      if (!body.current || !camera) return false;
      const s = strikeOf(heavy, light >= weaponMoves(st.equipment?.weapon).steps);
      s.felt = playerFight.felt;
      // A full charge of Everfrost freezes everything about the player.
      if (heavy && s.moves.art === 'freeze' && (st.frostCharge ?? 0) >= 1) { landNova(s, { body: body.current }); return true; }
      return bladeSwings(s, { camera, body: body.current, wallAt });
    },
  };
}
