import { useRef, useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';
import * as THREE from 'three';
import { useGameSounds } from '../SoundManager';
import { useGameStore } from '../store/useGameStore';
import { ecs, mobsQuery } from '../ecs/world.ts';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { Point, Triple } from '../types/place.ts';
import { GameMethods, type DamageKind, type DamageSource } from '../GameMethods.ts';
import { convertMobToAlly } from '../game/allegiance.ts';
import { canPlayerDamage, damageableInCone, nearestDamageable } from '../combat/targeting.ts';
import { isPlayerSource, isDirectPlayerHit, isPlayersBlow, attributionSource } from '../combat/damageSource.ts';
import { sparkFor, hitKnockback, deathBurst } from '../game/mobHitFx.ts';
import { emitMobKill } from '../game/mobKillBus.ts';
import { killXP } from '../game/killReward.ts';
import { killCoins } from '../game/killCoins.ts';
import { isFrozen, shatter } from '../game/frost.ts';
import { throwShards } from '../arms/armsWorld.ts';
import { provokeCreature } from '../game/mobTypes.ts';
import { DEATH_DISSOLVE_MS } from '../game/deathFx.ts';
import { hitstopForHit } from '../game/hitstop.ts';
import { riposteDamage } from '../game/perfectDodge.ts';
import { glassDealt } from '../game/relics.ts';
import { worldNow } from '../game/worldClock.ts';
import { nextSpawnId } from './_npcShared.ts';
import { playerSensePoint } from './playerSensePoint.ts';
import { isBloodRank } from '../game/eliteRank.ts';
import { bossCombat, BOSS_TARGET_ID } from '../game/bossCombat.js';
import { simStream } from '../game/simRandom.ts';
import { net } from '../net/role.ts';
import { fightLine } from '../audio/fightLine.ts';
import { hitVoice, painVoice } from '../audio/voicePick.ts';
import { pressPoise } from '../game/poise.ts';
import { playerBlow } from '../utils/combat.js';
import { HITSTOP } from '../game/trauma.ts';

const DROP_POP = simStream('drop-pop');

const _from = { x: 0, y: 0, z: 0 };

/** A number, or a word, that rises off what was struck. */
export interface DamageNumber {
  id: number; damage: number; position: Triple; type?: DamageKind | 'coin'; big?: boolean;
  isXP?: boolean; isAnvil?: boolean; isPerfect?: boolean; isCounter?: boolean;
}
/** The ring a direct blow leaves. */
export interface Shockwave { id: number; type: DamageKind; big: boolean; position: Triple }
interface Shown { setDamageNumbers: Dispatch<SetStateAction<DamageNumber[]>>; setShockwaves: Dispatch<SetStateAction<Shockwave[]>>; damageId: RefObject<number> }

/** Every blow on a monster lands here, and every death is paid here: it installs damageMob, killMob, captureMob and the two
 *  hit tests on GameMethods. */
export const CombatSystem = ({ setDamageNumbers, setShockwaves, damageId }: Shown) => {
  const counterSaidAt = useRef(-Infinity); // one word for a blow that countered several
  const { playHit } = useGameSounds();
  useEffect(() => {
    /** A mob's death as this browser shows and pays it: the motes and the drops of `source`'s kill, the burst, the event. */
    const killMob = (entity: Mob, source: DamageSource = 'player') => {
      const store = useGameStore.getState();

      // Spawn warm-gold XP motes (recoloured from the old garish green). XP drops only on YOUR kills
      // (S2-B3-M1: ally kills would farm pickups). CAP the COUNT so a high-XP kill is a tasteful few
      // motes, not a confetti storm — and scale each mote's value to totalXP/count so no XP is lost.
      const totalXP = isPlayerSource(source) ? killXP(entity.type, entity.elite) : 0; // attribution: a burn kill is YOUR kill
      // A blood monster's coins spill too (night/bloodPay.ts, off the kill event), so its XP comes in fewer, larger motes.
      const blood = isBloodRank(entity.elite);
      const count = totalXP > 0 ? Math.min(blood ? 3 : 6, Math.max(1, Math.round(totalXP / 8))) : 0;
      const orbValue = count > 0 ? Math.ceil(totalXP / count) : 0;
      for (let i = 0; i < count; i++) {
        const angle = DROP_POP() * Math.PI * 2;
        const speed = 1.0 + DROP_POP() * 1.4;  // gentler scatter (was 1.5 + 2.5 -> "spilled like confetti")
        const vx = Math.cos(angle) * speed;
        const vy = 3 + DROP_POP() * 2.2; // softer upward pop (was 4 + 4)
        const vz = Math.sin(angle) * speed;

        ecs.add({
          id: nextSpawnId(),
          isXPOrb: true,
          position: new THREE.Vector3(entity.position.x, entity.position.y + 0.2, entity.position.z),
          velocity: new THREE.Vector3(vx, vy, vz),
          amount: orbValue,
          spawnTime: performance.now(),
          age: 0
        });
      }

      // Death FINISHER: a bigger, mob-coloured spark burst so a kill reads as a payoff (was silent --
      // the mob just vanished). Reuses the proven GPU spark pool; capture-safe (no kills under capture).
      // W2-T5: pass the FULL deathBurst descriptor -- db.color carries the hue-preserving dark-mob
      // tint floor, db.burst selects the upward-biased death velocity branch, hitDir gives the rise
      // a directional lean away from the player. A t=0 flash + a fading ground decal are spawned too.
      const db = deathBurst(entity.type);
      const deathPos = new THREE.Vector3(entity.position.x, entity.position.y + 0.8, entity.position.z);
      if (store.triggerGPUSparks && source !== 'player-blade') {
        store.triggerGPUSparks(deathPos, db.color, db.count, db.burst, entity.hitDirection);
      }
      if (GameMethods.spawnDeathFx && source !== 'player-blade') { // a body thrown by a blade says it itself (fight/felled.ts)
        GameMethods.spawnDeathFx([entity.position.x, entity.position.y, entity.position.z], deathPos.y, db.color);
      }
      const purse = isPlayerSource(source) && !blood ? Math.round(killCoins(entity.type, entity.elite) * (entity.mission === 'rift' ? 0.25 : 1)) : 0; // up there they come by the dozen
      if (purse > 0) {
        store.addCoins(purse);
        store.playSpatialSound?.('coin', [entity.position.x, entity.position.y, entity.position.z], 1, 14);
        setDamageNumbers((nums) => [...nums, { id: damageId.current++, damage: purse, type: 'coin', position: [entity.position.x, entity.position.y + 0.5, entity.position.z] }]);
      }
      emitMobKill(entity.type, [entity.position.x, entity.position.y, entity.position.z], attributionSource(source), entity); // M3.5 fan-out + B3-M1 attribution
      // M2 #7 death weight: defer removal behind a dissolve so a kill has WEIGHT (XP / spark / kill-bus
      // already fired this frame). The dying-sweep removes the corpse after the dissolve elapses.
      entity.dyingUntil = performance.now() + DEATH_DISSOLVE_MS;
    };

    const damageMob = (id: EntityId, damage = 25, type: DamageKind = 'physical', source: DamageSource = 'player', spawnRing = true) => {
      // THE DRAGON ON THE ONE DAMAGE PATH (reset plan row 25; DECISIONS 2026-10-30 item 126): hurl and its slam, the
      // squad, the element zones and the burns find the dragon beside the mobs (game/bossCombat.js bossTargets) and
      // hand its id here, as they hand a mob's.
      if (id === BOSS_TARGET_ID) return hitDragon(damage, type, source);
      const entity = mobsQuery.entities.find(e => e.id === id);
      if (!entity) return null;

      // B1 (18-domain review): THE choke point. Every damage path in the game funnels through here —
      // melee, spell projectiles, the fireball DoT, chain lightning, element zones (which apply to
      // `mobsQuery.entities` wholesale), hurl impacts, and ally squad AI. The hub questgivers sit in
      // mobsQuery on purpose (they reuse the MobModel renderer), so ONE guard here is what makes
      // "you cannot delete the game's service layer by mashing left-click" an invariant rather than
      // a filter each caller has to remember. Refuse before any side effect fires.
      if (!canPlayerDamage(entity)) return null;

      // A guardian under its crust (missions/): nothing gets through until the bell's toll cracks it off.
      if (entity.crusted) { GameMethods.mission?.clang(entity, source); return null; }
      if (isPlayerSource(source)) entity.fought = true; // this player had a hand in it, whoever ends it (night/bloodPay.ts)

      if (isPlayerSource(source)) damage = Math.round(damage * glassDealt(useGameStore.getState()));

      // THE RIPOSTE (game/perfectDodge.js): a mob a perfect dodge staggered takes 1.5x from the PLAYER's damage —
      // melee, spells and their burns — for as long as the stagger lasts on the world clock. Not an ally's or a
      // hazard's: the opening is the player's reward, and an ally's 30 must not become a 45 "crit" (R8.5).
      // A frozen monster breaks at the next direct blow instead (game/frost.js), and its shards fly on.
      const broken = isPlayersBlow(source) && isFrozen(entity, worldNow());
      if (broken) {
        damage = shatter(entity, damage);
        type = 'iceball';
        throwShards(entity.position, entity.maxHealth || 60);
      } else if (isPlayerSource(source)) damage = riposteDamage(damage, entity, worldNow());

      // Phase 9 / S1-D-M1: Visceral Hitstop (micro-freeze for game feel).
      // Was a MAIN-THREAD BUSY-WAIT (a spin loop on the wall clock) that froze
      // the entire tab — rendering, audio, AND input — for 35ms. Replaced with a
      // non-blocking store flag: a `performance.now()` timestamp the player movement
      // loop reads to clamp its motion toward zero for the window. Same felt micro-
      // freeze, zero main-thread stall, and it benefits every damageMob caller
      // (melee AND spells). Shorter window (28ms) since it's now a true motion dip,
      // not a wall-clock stall stacked on top of frame time.
      // S2-B3-M1: hitstop is PLAYER feel — an ally's hit must not clamp the player's motion.
      // SOTA M1: weight-TIERED hitstop (was a flat 28ms that collapsed the light/heavy/crit hierarchy --
      // the audit's #1 game-feel gap). Tier by the incoming damage (matches the isCrit>=40 proxy below) +
      // scale by the global juiceIntensity dial.
      // isDirectPlayerHit, not isPlayerSource: a burn TICK is the player's damage but not the player's
      // input, and clamping their motion four times after the cast is a bug wearing feel's clothes.
      // How hard it lands is what it takes out of this one: thirty is a third of a husk and a scratch on a brute.
      const force = Math.min(damage, (damage * 100) / (entity.maxHealth || 100));
      if (isDirectPlayerHit(source)) {
        const ji = useGameStore.getState().juiceIntensity ?? 1;
        useGameStore.getState().triggerHitstop(hitstopForHit(force, ji));
      }

      const store = useGameStore.getState();

      // Hit direction (away-from-player, world unit) -- computed up-front so the camera shake, the
      // spark cone, AND the flinch tilt all share the SAME vector (pure pulls -> game/mobHitFx.js).
      // Away from the body, where the mobs sense the player (systems/playerSensePoint.js), not from the camera:
      // the roar's reveal stands the camera 4.5 m behind the body, and a mob is knocked away from the blow.
      const { knockback, hitDir } = hitKnockback(entity.position, store.gameCamera ? playerSensePoint(store.gameCamera, _from) : null);
      if (knockback && source !== 'player-blade') entity.knockback = knockback;
      entity.hitDirection = new THREE.Vector3(hitDir[0], hitDir[1], hitDir[2]);

      // NOTE (M5 review [B]): this is a MAGNITUDE proxy ("big hit -> bigger spray"), NOT the crit
      // source-of-truth (that's the real isCrit at Components.jsx triggerMeleeAttack). Since M5 the
      // incoming `damage` is form-multiplied, so heavy beast forms (ice/golem) cross 40 more often and
      // light forms (comet/hawk) less — intended feel. Thread the real isCrit here only if Kevin wants
      // the spray to track the crit ROLL rather than the damage magnitude (combat-differentiation depth).
      const isCrit = force >= 40;
      // S2-B3-M1: camera shake is PLAYER feel — 3 allies on attack cooldowns would judder it continuously.
      if (isDirectPlayerHit(source) && store.triggerCameraShake) {
        store.triggerCameraShake(isCrit ? 1.6 : 1.0, hitDir[0], hitDir[2]);
      }

      // Phase 11: Spatial Hit Sound
      if (source === 'player-blade' && !broken) { /* the blade sounds its own (fight/FightHero.tsx) */ } else if (type === 'physical' && !broken && isDirectPlayerHit(source) && fightLine.hear) {
        fightLine.hear.strikes(entity.type, [entity.position.x, entity.position.y + 0.8, entity.position.z], entity.health <= damage);
      } else if (store.playSpatialSound) {
        store.playSpatialSound(broken ? 'freezeShatter' : hitVoice(entity.type), [entity.position.x, entity.position.y, entity.position.z]);
      } else {
        playHit();
      }

      // SOTA High-performance fully GPU-driven particle burst triggering
      if (store.triggerGPUSparks && !(source === 'player-blade' && type === 'physical')) {
        const { color: sparkColor, count } = sparkFor(type, isCrit); // pure pull -> game/mobHitFx.js (S3-M6)

        store.triggerGPUSparks(
          new THREE.Vector3(entity.position.x, entity.position.y + 0.8, entity.position.z),
          sparkColor,
          count,
          type,
          hitDir
        );
      }

      // Its poise wears down with every blow, and breaks (game/poise.js).
      if (isPlayersBlow(source) && !broken && !entity.passive && entity.health > damage && !entity.dyingUntil) {
        const reels = pressPoise(entity, damage, worldNow(), playerBlow(store));
        if (reels) {
          const at: Triple = [entity.position.x, entity.position.y + 0.6, entity.position.z];
          if (source !== 'player-blade') store.triggerHitstop?.(HITSTOP.heavy * (store.juiceIntensity ?? 1));
          if (reels !== 'counter' && fightLine.hear) fightLine.hear.stagger(at);
          else store.playSpatialSound?.(reels === 'counter' ? 'parry' : 'slam', at, reels === 'counter' ? 1.1 : 1.5, 20);
          if (reels === 'counter' && performance.now() - counterSaidAt.current > 300) {
            counterSaidAt.current = performance.now();
            setDamageNumbers((nums) => [...nums, { id: damageId.current++, damage: 0, isCounter: true, position: at }]);
          }
        }
      }

      // A mob a friend's browser runs is struck there; here it only shows the blow, and never dies of it (net/mobSync.js).
      if (entity.remote) {
        entity.health = Math.max(1, entity.health - damage);
        net.hit?.(entity, damage, type, source);
      } else entity.health -= damage;
      entity.lastHit = performance.now();
      const cry = entity.dyingUntil || !isPlayersBlow(source) && entity.health > 0 ? null : painVoice(entity, entity.lastHit);
      if (cry) store.playSpatialSound?.(cry, [entity.position.x, entity.position.y + 1, entity.position.z]);
      // A calm roster creature turns on whoever strikes it, and only then can Soulbind take it (game/creatures.js).
      provokeCreature(entity);

      setDamageNumbers(nums => [...nums, {
        id: damageId.current++,
        damage,
        type,
        big: isCrit,
        position: [entity.position.x, entity.position.y, entity.position.z]
      }]);

      // spawnRing=false from spell-projectile hits, which render their own SpellImpactPop ring
      // (EnhancedMagicSystem.createSpellImpact) — avoids the double ImpactShockwave+SpellImpactPop stack.
      // Also direct-only: a shockwave ring is the visual report of an IMPACT, and a DoT tick is not one.
      if (spawnRing && isDirectPlayerHit(source)) setShockwaves(waves => [...waves, {
        id: damageId.current++,
        type,
        big: isCrit,
        position: [entity.position.x, entity.position.y + 0.1, entity.position.z]
      }]);

      if (broken && entity.health <= (entity.remote ? 1 : 0)) entity.inPieces = true; // the shards are the body
      if (entity.health <= 0 && !entity.dyingUntil) killMob(entity, net.killed ? net.killed(entity, source) : source);
      return entity;
    };

    // A hit on the dragon: its damage through damageBoss (the riposte for the player's sources, world/bossSystem.js), and
    // the player-feel effects a mob's hit gets: a direct hit's freeze, the hit sound and sparks at its body. Returns the
    // record while the dragon fights, else null, so a burn on a dead dragon stops (game/burnManager.js).
    const hitDragon = (damage: number, type: DamageKind, source: DamageSource) => {
      const store = useGameStore.getState();
      if (!bossCombat.active || !(bossCombat.health > 0) || typeof store.damageBoss !== 'function') return null;
      store.damageBoss(damage, source);
      if (isDirectPlayerHit(source)) store.triggerHitstop(hitstopForHit(damage, store.juiceIntensity ?? 1));
      const p = bossCombat.position;
      store.playSpatialSound?.('hit:scale', [p.x, p.y, p.z]);
      if (store.triggerGPUSparks) {
        const { color, count } = sparkFor(type, damage >= 40);
        store.triggerGPUSparks(new THREE.Vector3(p.x, p.y + 0.8, p.z), color, count, type);
      }
      return bossCombat;
    };

    // S2-B3-M3: capture a mob into the squad — the SNARE bind's apply-path (M4 calls this).
    const captureMob = (id: EntityId) => {
      const entity = mobsQuery.entities.find(e => e.id === id);
      if (!entity || entity.health <= 0) return null;
      const ally = convertMobToAlly(ecs, entity);
      if (ally) net.taken?.(ally);
      return ally;
    };

    GameMethods.damageMob = damageMob;
    GameMethods.killMob = killMob;
    GameMethods.captureMob = captureMob;

    // B1: projectile hit-resolution is a NEAREST test, not a first-in-ECS test. The old `.find()`
    // returned whichever entity miniplex happened to hold first, so a fireball aimed dead at a zombie
    // resolved against a cow standing behind it if the cow was inserted first. `nearestDamageable`
    // also skips the questgivers, so a spell now passes THROUGH the healer to the enemy behind her
    // instead of detonating on her face.
    const checkMobCollision = (pos: Point, range = 3, excludeIds: ReadonlySet<EntityId> | null = null) => nearestDamageable(mobsQuery.entities, pos, range, excludeIds, useGameStore.getState().getMobFloor);

    // Cone geometry lives in the pure, unit-tested `isPointInCone` (src/combat/cone.js) so the SAME
    // front-arc test is reused for the boss (Components.jsx triggerMeleeAttack). B1 adds the allegiance
    // filter: `damageableInCone` = in-cone AND not a hub questgiver. Livestock stay in — hunting is a
    // feature; deleting the merchant is not. A wall in the way stops the swing, the snare and the aim alike (combat/blowPath.ts).
    const checkMobsInMeleeCone = (playerPos: Point, lookDir: Point, range = 4.5, angleRad = Math.PI / 2) =>
      damageableInCone(mobsQuery.entities, playerPos, lookDir, range, angleRad, useGameStore.getState().getMobFloor);

    GameMethods.checkMobCollision = checkMobCollision;
    GameMethods.checkMobsInMeleeCone = checkMobsInMeleeCone;
  }, [setDamageNumbers, setShockwaves]);

  return null;
};
