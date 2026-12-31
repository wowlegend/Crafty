// bladeBooks.ts: what the game does for a blow the player's own blade landed (fight/playerFight.ts): the damage of the weapon in hand with
// the wearer's strength and luck behind it, the weapon's art on whom it met, and, once a swing, all that it reaches that is no monster.
import type { RefObject } from 'react';
import type { RapierRigidBody } from '@react-three/rapier';
import type { Mob } from '../ecs/entity.ts';
import { GameMethods } from '../GameMethods.ts';
import type { Books } from '../fight/hero.ts';
import { playerFight } from '../fight/playerFight.ts';
import { GIVES } from '../fight/charge.ts';
import type { Move } from '../fight/types.ts';
import { blowLands, feetOf, lineOpen } from '../combat/blowPath.ts';
import { EYE_HEIGHT_M, SWING_APEX_OVER_BODY_M } from '../combat/swingOrigin.ts';
import { bossCombat } from '../game/bossCombat.ts';
import { net } from '../net/role.ts';
import type { Point } from '../types/place.ts';
import { slantOf } from '../fight/contact.ts';
import { spent } from '../fight/ourBlows.ts';
import { wrap } from '../fight/fighter.ts';
import { isStaggered } from '../game/perfectDodge.ts';
import { getWeaponBaseDamage } from '../game/equipment.ts';
import { weaponMoves, type Moves } from '../game/weapons.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { solveMeleeDamage } from '../combat/damage.js';
import type { Great } from '../fight/dragonFoe.ts';
import { callAxe, reachesDragon } from './armsWorld.ts';
import { bladeMeets, bladeOnDragon, bladeRuns, bladeSwings, echoRings, landNova, type Stance, type Strike } from './strike.ts';

/** A full charge, on the ground or out of a leap, which is the weapon's own great blow; and any that throws whom it meets off their feet. */
const charged = (m: Move) => !!m.held, great = (m: Move) => !!m.blow.least;

/** What leaves the hand has left the blow too, so it takes with it what holding for it gave. */
const kept = (h: Moves['heavy'], { held }: Move) => (h.kind === 'throw' && held ? { ...h, mult: h.mult * GIVES[held].damage, width: h.width * GIVES[held].reach } : h);
/** The blow as the game's strike has it. */
function strikeOf(move: Move): Strike {
  const st = useGameStore.getState(), moves = weaponMoves(st.equipment?.weapon);
  const { damage, isCrit } = solveMeleeDamage(st.getEffectiveAttributes?.() ?? { strength: 10, agility: 10 }, getWeaponBaseDamage(st.equipment?.weapon, st.weaponTemper));
  return { moves, shape: moves.shapes[great(move) ? moves.steps : 1], heavy: charged(move) ? kept(moves.heavy, move) : null, dealt: damage, isCrit, sparkType: 'physical', last: true, step: Number(/^light(\d)/.exec(move.clip)?.[1] ?? 1), slant: slantOf(move) };
}

export function damageBy(body: RefObject<RapierRigidBody | null>, wallAt: Stance['wallAt']): Books & { dragon: NonNullable<Great['hurt']> } {
  let fresh = false; // a swing is one blow landed, however many it goes through
  let open = false, met = false; // and one for the powers, from the edge going live until it has gone through everyone
  return {
    hurt(e: Mob, share, blow, move) {
      const reeled = isStaggered(e, worldNow()), s = strikeOf(move);
      s.first = fresh;
      const wounds = bladeMeets(s, e, Math.round(s.dealt * share * s.moves.might), great(move), blow.dir);
      if (!wounds && !e.crusted) return null;
      if (fresh && !met) echoRings(s);
      met = true; // a blade that rings on a crust has met something, as a thrown axe has (strike.ts)
      if (!wounds) return 'immune';
      if (fresh) { fresh = false; GameMethods.blowLanded?.(e); }
      if (spent(e)) return 'killed';
      return !reeled && isStaggered(e, worldNow()) ? 'broke' : null;
    },
    dragon(share, _blow, move) {
      const reeled = isStaggered(bossCombat, worldNow()), s = strikeOf(move);
      if (!bladeOnDragon(s, Math.round(s.dealt * share * s.moves.might), great(move))) return null;
      if (fresh && !met) echoRings(s);
      met = true; fresh = false;
      if (!(useGameStore.getState().bossHealth > 0)) return 'killed';
      return !reeled && isStaggered(bossCombat, worldNow()) ? 'broke' : null;
    },
    ends(e, share) {
      const st = useGameStore.getState(), m = weaponMoves(st.equipment?.weapon);
      return e.health > 0 && e.health <= e.maxHealth * 0.4 && e.health <= getWeaponBaseDamage(st.equipment?.weapon, st.weaponTemper) * share * m.might;
    },
    reaches: (e, from) => blowLands(useGameStore.getState().getMobFloor, from, from.y, e.position, feetOf(e)),
    reachesGreat: (from, met) => reachesDragon(useGameStore.getState().getMobFloor, { x: from.x, y: from.y + 0.95 + SWING_APEX_OVER_BODY_M, z: from.z }, met),
    sees: (e, from) => lineOpen(useGameStore.getState().getMobFloor, from.x, from.y + 0.95 + EYE_HEIGHT_M, from.z, e.position.x, feetOf(e) + 1.5, e.position.z),
    toward(from, way, wide) {
      let yaw: number | null = null, least = Infinity;
      const tried = (p: Point, r: number) => {
        const to = Math.atan2(p.x - from.x, p.z - from.z), d = Math.hypot(p.x - from.x, p.z - from.z) - r, off = Math.abs(wrap(to - way)), cost = d + off * 1.5;
        if (d < 4.2 && off < wide && Math.abs(p.y - from.y - 1) < 3.2 && cost < least) { least = cost; yaw = to; }
      };
      for (const p of net.rivals?.() ?? []) tried(p, 0.4);
      return yaw;
    },
    swung(move) {
      const st = useGameStore.getState(), camera = st.gameCamera, s = strikeOf(move);
      fresh = true;
      open = met = false;
      if (!body.current || !camera) return false;
      s.felt = playerFight.ours.felt;
      const stance = { camera, body: body.current, wallAt, way: playerFight.behind ? playerFight.me.yaw : undefined };
      // A full charge of Everfrost freezes everything about the player.
      if (s.heavy && s.moves.art === 'freeze' && (st.frostCharge ?? 0) >= 1) { landNova(s, stance); return true; }
      // A flurry's many cuts are one to what no blade of this kind meets.
      if (s.heavy?.kind === 'flurry') s.dealt *= s.heavy.blows;
      const landing = bladeSwings(s, stance);
      open = landing !== 'taken';
      met = landing === 'met';
      return !open;
    },
    takes: callAxe,
    runs: (move, at, way, soles) => bladeRuns(strikeOf(move), at, way, soles, move.held ? GIVES[move.held].reach : 1),
    over() {
      if (open) GameMethods.powers?.done(met);
      open = false;
    },
  };
}
