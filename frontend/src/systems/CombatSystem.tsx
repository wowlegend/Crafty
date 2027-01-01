import { useRef, useEffect } from 'react';
import * as THREE from 'three';
import { useGameSounds } from '../audio/SoundManager';
import { useGameStore } from '../store/useGameStore';
import { alliesQuery, ecs, mobsQuery } from '../ecs/world.ts';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { Point, Triple } from '../types/place.ts';
import { GameMethods, type DamageKind, type DamageSource, type Judged } from '../GameMethods.ts';
import { bound, canBind, convertMobToAlly } from '../game/allegiance.ts';
import { isCreatureType } from '../game/creatureIds.ts';
import { REACH_MS, friendAsks, isAskedFor, isBeaten, onBeaten, reached, spared } from '../game/spare.ts';
import { roomAtHome } from '../world/squadChoices.ts';
import { hasLightWithin } from '../render/lightWithin.ts';
import { canPlayerDamage, damageableInCone, nearestDamageable } from '../combat/targeting.ts';
import { byHand, isPlayerSource, isDirectPlayerHit, isPlayersBlow, attributionSource } from '../combat/damageSource.ts';
import { sparkFor, hitKnockback } from '../game/mobHitFx.ts';
import { EVENTS, emit, on } from '../game/eventBus.ts';
import { emitMobKill } from '../game/mobKillBus.ts';
import { killXP } from '../game/killReward.ts';
import { killCoins } from '../game/killCoins.ts';
import { nightPays } from '../game/dark.ts';
import { isFrozen, shatter } from '../game/frost.ts';
import { throwShards } from '../arms/armsWorld.ts';
import { feetOf } from '../combat/blowPath.ts';
import { spreadsTo } from '../world/onTheGround.ts';
import { provokeCreature } from '../game/mobTypes.ts';
import { DEATH_DISSOLVE_MS } from '../game/deathFx.ts';
import { hitstopForHit } from '../game/hitstop.ts';
import { riposteDamage } from '../game/perfectDodge.ts';
import { glassDealt } from '../game/relics.ts';
import { leaderNow, worldNow } from '../game/worldClock.ts';
import { startle } from '../game/wildLife.ts';
import { BALANCE, isDown, throughPlate, tips } from '../game/greatOnes.ts';
import { spillPurse, spillWisps } from '../drops/spill.ts';
import { playerSensePoint } from './playerSensePoint.ts';
import { isBloodRank, isMighty } from '../game/eliteRank.ts';
import { bossCombat, BOSS_TARGET_ID } from '../game/bossCombat.js';
import { leadsWorld, net, onAct } from '../net/role.ts';
import { me } from '../net/players.ts';
import { fightLine } from '../audio/fightLine.ts';
import { showsBlow } from '../fight/friendFight.ts';
import { hitVoice, painVoice } from '../audio/voicePick.ts';
import { pressPoise } from '../game/poise.ts';
import { tellOnce } from '../utils/tellOnce.ts';
import { playerBlow } from '../combat/damage.js';
import { HITSTOP } from '../game/trauma.ts';
import { answersStorm, splits, throughTrait } from './traitFight.ts';
import { CHILD, ownChild } from '../game/heroes.ts';
import { countFalls } from '../fight/greatFoes.ts';
import { showNumber, showWord } from '../fight/numbers.ts';

const _from = { x: 0, y: 0, z: 0 };
const HAND_TO_HAND_M = 5;
/** The light blows, one after another, that bring a great one to its knee when none of them is an answer to a blow of its own. */
const BLOWS_TO_TIP = 24;
/** The share of its whole health that the last blow takes of one that bursts. */
const GREAT_BLOW = 0.34;

/** Whether the player would have this one: they can bind, one more has a place with them or at home, and they have just reached for it, or it is a
 *  creature or a hound of a kind they never had, or a starlit one (game/spare.ts). A calm beast is wanted when they reach for any. */
function wantsIt(entity: Mob): boolean {
  const s = useGameStore.getState(), now = worldNow();
  if (!s.binds || (bound(alliesQuery.entities).length >= s.binds && !roomAtHome(s))) return false;
  if (isAskedFor(entity, now)) return true;
  if ((isCreatureType(entity.type) || !!entity.passive) && now - reached.at < REACH_MS) return true;
  return isCreatureType(entity.type) ? !!entity.starlit || !s.fieldGuide.bound.includes(entity.type) : entity.type === 'duskhound' && ![...s.squad, ...s.home].some((m) => m.type === 'duskhound' || m.type === 'grimhound');
}

/** What a pet leaves of a mighty foe for the player to end, as a share of its health, and how near they have to be, metres. */
const LEFT_TO_THEM = 0.12, LEFT_WITHIN_M = 50;

/** Every blow on a monster lands here, and every death is paid here: it installs damageMob, killMob, captureMob and the two
 *  hit tests on GameMethods. */
export const CombatSystem = () => {
  const counterSaidAt = useRef(-Infinity); // one word for a blow that countered several
  const { playHit } = useGameSounds();
  useEffect(() => {
    /** A mob's death as this browser shows and pays it: the motes and the drops of `source`'s kill, the burst, the event. */
    const killMob = (entity: Mob, source: DamageSource = 'player', theirs = false) => {
      // Who leads a night or guards a place is the prize of whoever fought it: a pet's bite, a friend's or a fire's at the very end takes nothing away.
      if (entity.fought && isMighty(entity) || source === 'ally' && !theirs && ownChild()) source = 'player'; // a child fights by her creatures, and not by a friend's
      // Its experience is drawn out of it as wisps, few enough to follow with the eye, its purse is thrown out as coins, and gold motes rise
      // off it as it falls (drops/). Only for the player's own kills, a burn's too: an ally's would farm them. A blood monster's coins
      // are its own (night/bloodPay.ts, off the kill event), so its wisps are fewer and larger.
      const mine = isPlayerSource(source), blood = isBloodRank(entity.elite), pays = nightPays(useGameStore.getState(), entity), totalXP = mine ? Math.round(killXP(entity.type, entity.elite) * pays) : 0;
      const wisps = totalXP > 0 ? Math.min(blood ? 3 : 6, Math.max(1, Math.round(totalXP / 8))) : 0;
      if (wisps) spillWisps(totalXP, wisps, entity);
      GameMethods.spawnDeathFx?.(entity);
      if (entity.affix && !entity.remote) splits(entity);
      const purse = mine && !blood ? Math.round(killCoins(entity.type, entity.elite, !entity.passive) * (entity.mission === 'rift' ? 0.25 : pays)) : 0; // up there they come by the dozen
      if (purse > 0) spillPurse(purse, 3, [entity.position.x, entity.position.y, entity.position.z]);
      emitMobKill(entity.type, [entity.position.x, entity.position.y, entity.position.z], attributionSource(source), entity);
      entity.dyingUntil = performance.now() + DEATH_DISSOLVE_MS; // gone once it has dissolved (corpseSweep.ts)
    };

    const damageMob = (id: EntityId, damage = 25, type: DamageKind = 'physical', source: DamageSource = 'player', seeps = false, told?: Judged) => {
      // The squad, the elements and the burns find the dragon beside the mobs, and hand its id here as they do a mob's.
      const share = told || !ownChild() ? 1 : isPlayerSource(source) ? CHILD.deals : source === 'ally' ? CHILD.leads : 1; // a friend's was weighed on their own page
      if (id === BOSS_TARGET_ID) return hitDragon(Math.max(1, Math.round(damage * share)), type, source, seeps);
      const entity = mobsQuery.entities.find(e => e.id === id);
      if (!entity) return null;
      if (share !== 1 && damage < entity.health) damage = Math.max(1, Math.round(damage * share)); // what is meant to end it ends it

      // The village's people stand among the mobs, and every way to do harm comes through here: this one line keeps them alive.
      if (!canPlayerDamage(entity)) return null;

      // A guardian under its crust (missions/): nothing gets through until the bell's toll cracks it off.
      // The knight's guard faces one way, and a friend's own browser has asked whether their blow met it (missions/secrets/knight.ts).
      if (entity.crusted && !(entity.missionSworn && source === 'friend')) { GameMethods.mission?.clang(entity, source); return null; }
      if (isPlayerSource(source)) entity.fought = true; // this player had a hand in it, whoever ends it (night/bloodPay.ts)

      if (isPlayerSource(source)) damage = Math.round(damage * glassDealt(useGameStore.getState()));

      // THE RIPOSTE (game/perfectDodge.js): a mob a perfect dodge staggered takes 1.5x from the PLAYER's damage —
      // melee, spells and their burns — for as long as the stagger lasts on the world clock. Not an ally's or a
      // hazard's: the opening is the player's reward, and an ally's 30 must not become a 45 "crit" (R8.5).
      // A frozen monster breaks at the next direct blow instead (game/frost.js), and its shards fly on.
      const broken = isPlayersBlow(source) && isFrozen(entity, worldNow()), made = type;
      if (!broken && isPlayerSource(source)) damage = riposteDamage(damage, entity, worldNow());
      // Asleep by day, or only just up (game/wildLife.ts): the first blow counts for far more, and it is a while before it can answer.
      const caught = entity.crusted ? 1 : startle(entity, leaderNow() / 1000, worldNow(), useGameStore.getState().isDay === false);
      if (caught > 1 && isPlayersBlow(source)) {
        if (!broken) damage = Math.round(damage * caught);
        fightLine.hear?.stagger([entity.position.x, entity.position.y + 0.3, entity.position.z]);
        // From afar it is a good shot, and no soft tread.
        const eye = useGameStore.getState().gameCamera, from = eye && playerSensePoint(eye, _from);
        if (from && Math.hypot(entity.position.x - from.x, entity.position.z - from.z) < HAND_TO_HAND_M) emit(EVENTS.verbUsed, 'ambush');
      }
      const judged: Judged = told ?? {};
      // The blow itself meets what it wears, and the ice breaks of what got through: whoever is frozen reels, and a plate stands open.
      if (entity.trait || entity.affix) {
        damage = Math.round(throughTrait(entity, damage, type, source, playerBlow(useGameStore.getState()), judged, !!told));
        if (!(damage > 0)) return null;
        answersStorm(entity, source);
      }
      if (broken) {
        damage = shatter(entity, damage);
        type = 'iceball';
        throwShards(entity.position, entity.maxHealth || 60, (e) => spreadsTo({ x: entity.position.x, y: feetOf(entity), z: entity.position.z }, e));
      }
      if (entity.great) damage = onGreat(entity, damage, source, seeps);
      // A lord of the dark takes a blow by its natures' own rules, and what the player fights with is what the next one is made against.
      if (GameMethods.lords) {
        damage = Math.round(GameMethods.lords.takes(entity, damage, made, source, seeps, judged, !!told || source === 'friend'));
        if (!(damage > 0)) return null;
      }

      // The last blow on whoever leads a night or guards a place is the player's, where they are near enough to strike it: their pets felled one blood lord after
      // another behind a house, unseen (playtest, 1 Jan 2027). A child's own blows are their creatures', and those of whoever plays one beside them are theirs.
      if (source === 'ally' && !told && !byHand.on && isMighty(entity) && !ownChild() && useGameStore.getState().isAlive !== false && Math.hypot(entity.position.x - me().x, entity.position.z - me().z) < LEFT_WITHIN_M) {
        damage = Math.min(damage, Math.floor(entity.health - entity.maxHealth * LEFT_TO_THEM));
        if (damage <= 0) return entity;
      }

      // A creature the player could bind and never has is beaten before it is dead, once: it lies there to be taken (game/spare.ts).
      // One that another page runs is beaten there, by whoever of us would have it.
      if (!entity.remote) damage = spared(entity, damage, source, worldNow(), () => (told ? !!told.wanted : wantsIt(entity)), seeps);
      else if (isBeaten(entity, worldNow())) damage = onBeaten(entity, damage, source, worldNow(), seeps);
      else if (canBind(entity) && wantsIt(entity)) judged.wanted = true;
      if (damage <= 0) return entity;

      // The freeze is the player's feel: not for an ally's hit, nor for each tick of a burn. How long it lasts goes by what the blow
      // takes out of this one: thirty is a third of a husk and a scratch on a brute.
      const force = Math.min(damage, (damage * 100) / (entity.maxHealth || 100));
      if (isDirectPlayerHit(source)) {
        const ji = useGameStore.getState().juiceIntensity ?? 1;
        useGameStore.getState().triggerHitstop(hitstopForHit(force, ji));
      }

      const store = useGameStore.getState();

      // Away from the body, not from the camera, which the roar stands some metres behind it.
      const { knockback, hitDir } = hitKnockback(entity.position, store.gameCamera ? playerSensePoint(store.gameCamera, _from) : null);
      // What seeps in pushes nobody, and neither flashes, sounds nor sparks as a blow does: a body that stands in fire would flicker white with
      // every tick of it, and a cut among them would be one flash more.
      if (!seeps) {
        if (knockback && source !== 'player-blade') entity.knockback = knockback;
        entity.hitDirection = new THREE.Vector3(hitDir[0], hitDir[1], hitDir[2]);
      }

      // A big hit, not a rolled critical: it asks for more sparks and shakes the camera harder.
      const isCrit = force >= 40;
      if (isDirectPlayerHit(source)) store.triggerCameraShake(isCrit ? 1.6 : 1.0, hitDir[0], hitDir[2]);

      // A blade sounds and sparks its own (fight/FightHero.tsx), and so does that of a friend who is near.
      const byBlade = source === 'player-blade' || source === 'friend' && type === 'physical' && showsBlow(entity.hitBy, entity.position);
      if (seeps || byBlade && !broken) { /* there */ } else if (type === 'physical' && !broken && isDirectPlayerHit(source) && fightLine.hear) {
        fightLine.hear.strikes(entity.type, [entity.position.x, entity.position.y + 0.8, entity.position.z], entity.health <= damage);
      } else if (store.playSpatialSound) {
        store.playSpatialSound(broken ? 'freezeShatter' : hitVoice(entity.type), [entity.position.x, entity.position.y, entity.position.z]);
      } else {
        playHit();
      }

      if (store.triggerGPUSparks && !seeps && !(byBlade && type === 'physical')) {
        const { color: sparkColor, count } = sparkFor(type, isCrit); // pure pull -> game/mobHitFx.js (S3-M6)

        store.triggerGPUSparks(
          new THREE.Vector3(entity.position.x, entity.position.y + 0.8, entity.position.z),
          sparkColor,
          count,
          type,
          hitDir,
          isPlayersBlow(source) ? 'blow' : 'glint'
        );
      }

      // Its poise wears down with every blow, and breaks (game/poise.js).
      if (isPlayersBlow(source) && !broken && !entity.great && !entity.passive && entity.health > damage && !entity.dyingUntil) {
        const reels = pressPoise(entity, damage, worldNow(), playerBlow(store));
        if (reels) {
          const at: Triple = [entity.position.x, entity.position.y + 0.6, entity.position.z];
          if (source !== 'player-blade') store.triggerHitstop?.(HITSTOP.heavy * (store.juiceIntensity ?? 1));
          if (reels !== 'counter' && fightLine.hear) fightLine.hear.stagger(at);
          else store.playSpatialSound?.(reels === 'counter' ? 'parry' : 'slam', at, reels === 'counter' ? 1.1 : 1.5, 20);
          if (reels === 'counter' && performance.now() - counterSaidAt.current > 300) {
            counterSaidAt.current = performance.now();
            showWord(entity, 'counter');
          }
        }
      }

      // A mob a friend's browser runs is struck there; here it only shows the blow, and never dies of it (net/mobSync.js).
      if (entity.remote) {
        entity.health = Math.max(1, entity.health - damage);
        net.hit?.(entity, damage, type, source, seeps, judged);
      } else entity.health -= damage;
      const wall = performance.now();
      if (!seeps) entity.lastHit = wall;
      const cry = entity.dyingUntil || !isPlayersBlow(source) && entity.health > 0 ? null : painVoice(entity, wall);
      if (cry) store.playSpatialSound?.(cry, [entity.position.x, entity.position.y + 1, entity.position.z]);
      // A calm roster creature turns on whoever strikes it and does not fell it, and only then can Soulbind take it (game/creatures.js).
      if (entity.health > 0) provokeCreature(entity);

      showNumber(entity, damage, { type, big: isCrit && isPlayersBlow(source), small: !isPlayersBlow(source) });

      if (broken && entity.health <= (entity.remote ? 1 : 0)) entity.inPieces = true; // the shards are the body
      if (!entity.dyingUntil && entity.health <= (entity.remote ? 1 : 0)) {
        entity.endedBy = type;
        entity.bursts = isPlayersBlow(source) && damage > entity.maxHealth * GREAT_BLOW && hasLightWithin(entity);
      }
      if (entity.health <= 0 && !entity.dyingUntil) killMob(entity, net.killed ? net.killed(entity, source) : source, !!told);
      return entity;
    };

    /** One with a name and a bar (game/greatOnes.ts): one moment of blows breaks one plate of it, and the rest goes into its balance. */
    const onGreat = (e: Mob, damage: number, source: DamageSource, seeps: boolean) => {
      const now = worldNow(), full = e.maxHealth || e.health, store = useGameStore.getState();
      const { through, rang, cracked } = throughPlate(e, damage / full, e.health / full, now);
      const at: Triple = [e.position.x, e.position.y + 1, e.position.z];
      if (cracked) plateCracks(e, now);
      if (seeps || isDown(e, now) || !(e.health > through * full)) return Math.max(1, Math.round(through * full));
      const mine = isPlayerSource(source) || source === 'friend', raised = (e.windupUntil ?? 0) > now;
      const blows = (damage / playerBlow(store)) * (mine ? 1 : 0.4) * (raised ? BALANCE.counter : 1);
      if (tips(e, blows / BLOWS_TO_TIP + (rang > 0 ? 0.08 : 0), now)) toppled(e, at);
      return Math.max(1, Math.round(through * full));
    };
    /** A plate goes: seen, heard and said at the body. The dragon's hide is darker and its plates are greater. */
    const plateCracks = (e: Mob | typeof bossCombat, now: number) => {
      e.plateAt = now;
      showWord(e, 'cracked');
      const s = useGameStore.getState(), dragon = e === bossCombat, { x, y, z } = e.position;
      s.playSpatialSound?.('crustCrack', [x, y + 1, z], dragon ? 0.9 : 1.25, dragon ? 60 : 34);
      s.triggerGPUSparks?.(new THREE.Vector3(x, y + 1, z), dragon ? '#C9A6FF' : '#D9CDB8', dragon ? 44 : 34, 'physical', null, 'blow');
    };
    GameMethods.dragonPlate = (now: number) => plateCracks(bossCombat, now);
    GameMethods.plateCracks = plateCracks;
    const toppled = (e: Mob, at: Triple) => {
      const store = useGameStore.getState();
      showWord(e, 'down');
      store.triggerHitstop?.(HITSTOP.heavy * (store.juiceIntensity ?? 1));
      store.triggerCameraShake?.(2);
      if (fightLine.hear) fightLine.hear.stagger(at);
      store.playSpatialSound?.('slam', at, 0.7, 40);
      // Somebody found out on a third evening what had been the best of every great fight.
      if (tellOnce('crafty_saw_down')) store.addNotification?.('notice.itIsDown', 'quest');
    };
    GameMethods.toppled = (e: Mob) => toppled(e, [e.position.x, e.position.y + 1, e.position.z]);

    // A hit on the dragon: its damage through damageBoss (the riposte for the player's sources, dragon/encounter.ts), and
    // the player-feel effects a mob's hit gets: a direct hit's freeze, the hit sound and sparks at its body. Returns the
    // record while the dragon fights, else null, for who asks whether it met anything.
    const hitDragon = (damage: number, type: DamageKind, source: DamageSource, seeps: boolean) => {
      const store = useGameStore.getState();
      if (!bossCombat.active || !(bossCombat.health > 0) || typeof store.damageBoss !== 'function') return null;
      const had = store.bossHealth, own = isPlayersBlow(source);
      store.damageBoss(damage, source);
      // As strong as the blow was: its hide takes most of it, and its bar says how much is left. A friend's count of it is behind.
      if (!leadsWorld() || useGameStore.getState().bossHealth < had) showNumber(bossCombat, damage, { type, big: own && damage >= 40, small: !own });
      if (isDirectPlayerHit(source)) store.triggerHitstop(hitstopForHit(damage, store.juiceIntensity ?? 1));
      if (seeps) return bossCombat;
      const p = bossCombat.position;
      store.playSpatialSound?.('hit:scale', [p.x, p.y, p.z]);
      if (store.triggerGPUSparks) {
        const { color, count } = sparkFor(type, damage >= 40);
        store.triggerGPUSparks(new THREE.Vector3(p.x, p.y + 0.8, p.z), color, count, type, null, own ? 'blow' : 'glint');
      }
      return bossCombat;
    };

    /** Takes a monster into the squad: the snare's bind. */
    const captureMob = (id: EntityId) => {
      const entity = mobsQuery.entities.find(e => e.id === id);
      if (!entity || entity.health <= 0) return null;
      const ally = convertMobToAlly(ecs, entity);
      if (ally) { net.taken?.(ally); emit(EVENTS.mobBound, ally.id); }
      return ally;
    };

    GameMethods.damageMob = damageMob;
    GameMethods.killMob = killMob;
    GameMethods.captureMob = captureMob;
    GameMethods.comesApart = splits;

    // The nearest, not the first: a fireball flies through a villager to the enemy behind them, and hits the zombie before the cow.
    const checkMobCollision = (pos: Point, range = 3) => nearestDamageable(mobsQuery.entities, pos, range, useGameStore.getState().getMobFloor);

    // Beasts of the field can be hit, the people of the village cannot. A wall in the way stops the swing, the snare and the aim alike.
    const checkMobsInMeleeCone = (playerPos: Point, lookDir: Point, range = 4.5, angleRad = Math.PI / 2) =>
      damageableInCone(mobsQuery.entities, playerPos, lookDir, range, angleRad, useGameStore.getState().getMobFloor);

    GameMethods.checkMobCollision = checkMobCollision;
    GameMethods.checkMobsInMeleeCone = checkMobsInMeleeCone;
    // Whoever reaches for a creature says so to all who are there (player/snare.ts).
    const offs = [countFalls(), onAct('bind.ask', (id, by) => { if (Number.isInteger(id)) emit(EVENTS.asksFor, id as unknown as number, by.id); }),
      on(EVENTS.asksFor, (id, by) => { if (by !== me().id) friendAsks(id, worldNow()); })];
    return () => { for (const off of offs) off(); };
  }, []);

  return null;
};
