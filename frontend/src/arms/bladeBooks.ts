// bladeBooks.ts: what the game does for a blow the player's own blade landed (fight/playerFight.ts): the damage of the weapon in hand with
// the wearer's strength and luck behind it, the weapon's art on whom it met, and, once a swing, all that it reaches that is no monster.
import type { RefObject } from 'react';
import type { RapierRigidBody } from '@react-three/rapier';
import type { Mob } from '../ecs/entity.ts';
import { GameMethods } from '../GameMethods.ts';
import { playerFight, type Books } from '../fight/playerFight.ts';
import type { Move } from '../fight/types.ts';
import { blowLands, feetOf } from '../combat/blowPath.ts';
import { isStaggered } from '../game/perfectDodge.ts';
import { getWeaponBaseDamage } from '../game/equipment.ts';
import { weaponMoves } from '../game/weapons.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { solveMeleeDamage } from '../utils/combat.js';
import { bossCombat } from '../game/bossCombat.ts';
import type { Great } from '../fight/dragonFoe.ts';
import { callAxe } from './armsWorld.ts';
import { bladeMeets, bladeOnDragon, bladeRuns, bladeSwings, landNova, type Stance, type Strike } from './strike.ts';

/** A full charge, which is the weapon's own great blow; and any that throws whom it meets off their feet. */
const charged = (m: Move) => m.clip === 'charged', great = (m: Move) => !!m.blow.least;

/** The blow as the game's strike has it. */
function strikeOf(move: Move): Strike {
  const st = useGameStore.getState(), moves = weaponMoves(st.equipment?.weapon);
  const { damage, isCrit } = solveMeleeDamage(st.getEffectiveAttributes?.() ?? { strength: 10, agility: 10 }, getWeaponBaseDamage(st.equipment?.weapon, st.weaponTemper));
  return { moves, shape: moves.shapes[great(move) ? moves.steps : 1], heavy: charged(move) ? moves.heavy : null, dealt: damage, isCrit, sparkType: 'physical', last: true };
}

export function damageBy(body: RefObject<RapierRigidBody | null>, wallAt: Stance['wallAt']): Books & { dragon: NonNullable<Great['hurt']> } {
  let fresh = false; // a swing is one blow landed, however many it goes through
  let open = false, met = false; // and one for the powers, from the edge going live until it has gone through everyone
  return {
    hurt(e: Mob, share, blow, move) {
      const reeled = isStaggered(e, worldNow()), s = strikeOf(move);
      if (!bladeMeets(s, e, Math.round(s.dealt * share * s.moves.might), great(move), blow.dir)) return null;
      met = true;
      if (fresh) { fresh = false; GameMethods.blowLanded?.(e); }
      if (!(e.health > 0)) return 'killed';
      return !reeled && isStaggered(e, worldNow()) ? 'broke' : null;
    },
    dragon(share, _blow, move) {
      const reeled = isStaggered(bossCombat, worldNow()), s = strikeOf(move);
      if (!bladeOnDragon(s, Math.round(s.dealt * share * s.moves.might), great(move))) return null;
      met = true; fresh = false;
      if (!(useGameStore.getState().bossHealth > 0)) return 'killed';
      return !reeled && isStaggered(bossCombat, worldNow()) ? 'broke' : null;
    },
    ends(e, share) {
      const st = useGameStore.getState(), m = weaponMoves(st.equipment?.weapon);
      return e.health > 0 && e.health <= e.maxHealth * 0.4 && e.health <= getWeaponBaseDamage(st.equipment?.weapon, st.weaponTemper) * share * m.might;
    },
    reaches: (e, from) => blowLands(useGameStore.getState().getMobFloor, from, from.y, e.position, feetOf(e)),
    swung(move) {
      const st = useGameStore.getState(), camera = st.gameCamera, s = strikeOf(move);
      fresh = true;
      open = met = false;
      if (!body.current || !camera) return false;
      s.felt = playerFight.felt;
      // A full charge of Everfrost freezes everything about the player.
      if (s.heavy && s.moves.art === 'freeze' && (st.frostCharge ?? 0) >= 1) { landNova(s, { body: body.current }); return true; }
      // A flurry's many cuts are one to what no blade of this kind meets.
      if (s.heavy?.kind === 'flurry') s.dealt *= s.heavy.blows;
      const { yaw } = playerFight.me, landing = bladeSwings(s, { camera, body: body.current, wallAt, way: { x: Math.sin(yaw), z: Math.cos(yaw) } });
      open = landing !== 'taken';
      met = landing === 'met';
      return !open;
    },
    takes: callAxe,
    runs: (move, at, way) => bladeRuns(strikeOf(move), at, way),
    over() {
      if (open) GameMethods.powers?.done(met);
      open = false;
    },
  };
}
