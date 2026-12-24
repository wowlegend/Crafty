// run.ts — the giant in the running game: it wakes under whoever opens its chest, fights the one way on every screen, is
// hurt where it can be, throws its riders, and lies down over its treasure. The story is the store's `missions.giant`
// (rules.ts); the fight as it goes is the store's `giantFight` (moves.ts), which the world's leader alone writes.
//
// Every browser holds the same giant from that state and the clock, and answers for its own player only: what strikes them,
// what throws them, what they hit. A blow is a request (net/role.ts).
import { GameMethods } from '../../GameMethods.ts';
import type { World } from '@dimforge/rapier3d-compat';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { ALL_CRYSTALS, FRESH, sanitize, step as stepStory, type GiantStory } from './rules.ts';
import { CLAW_BLOWS, CRUST, CROWN_R, OWN_GOAL, begin, crystalBlows, crystalFoot, nextAct, wakeFight, type Foe } from './brain.ts';
import { BEAT, REACH, beamAt, clawDown, copyPose, fromStance, into, lean, looseAt, makePose, marksOf, over, poseOf, standAt, sweepAt, underClaw, waveAt, type Act, type Fight, type Flat, type Mark, type Stand } from './moves.ts';
import { ARMS, BARNACLES, BELLY, CRYSTALS, EYES, footOf, heightAt, shellAt, shellPoint, shellTop } from './plan.ts';
import { giantAwakens, giantTier } from './tiers.ts';
import type { GiantSite as Site } from './where.ts';
import { makeRig } from './rig.ts';
import { makeFeel } from './feel.ts';
import { makeColliders, type Colliders } from './colliders.ts';
import { missionKit } from '../kit.ts';
import { makeEar } from '../calls.ts';
import type { CompassMark, Deck, MissionDeps, MissionKit } from '../types.ts';
import type { GameState } from '../../store/gameState.ts';
import type { Line } from '../../i18n/i18n.ts';
import type { VoiceName } from '../../audio/voiceNames.ts';
import { act as request, isNumber, leadsWorld, onAct } from '../../net/role.ts';
import { me, players } from '../../net/players.ts';
import { placeBody } from '../../game/kinematicMove.ts';
import { EYE_HEIGHT_M } from '../../combat/swingOrigin.ts';
import { tossPlayer, travelPose } from '../../travel/travel.ts';
import { HOOK } from '../../travel/hook.ts';
import { dismount, riding } from '../../pets/ride.ts';
import { pet, petErrand } from '../../pets/petBrain.ts';
import { STAGES } from '../../pets/pup.ts';
import { hasPower } from '../powers.ts';
import { getWeaponBaseDamage } from '../../game/equipment.ts';
import { fightHurts } from '../../fight/hurts.ts';
import { wrapAngle } from '../../utils/maths.ts';

interface Xyz { x: number; y: number; z: number }
type GiantGame = Partial<Pick<GameState, 'giantFight' | 'markGameWon' | 'isAlive' | 'maxHealth' | 'nightCount' | 'juiceIntensity' | 'weaponTemper' | 'equipment' | 'pup' | 'missions' | 'missionHere' | 'bossTier' | 'bossDefeated'
  | 'damagePlayer' | 'isPlayerInvincible' | 'playSpatialSound' | 'triggerCameraShake' | 'triggerHitstop' | 'triggerGPUSparks' | 'addNotification' | 'playerRigidBodyRef' | 'gameCamera' | 'endingPending' | 'missionShot'>>;
/** One-off moments of the fight, for the scene to draw: dust, water, splinters. `at` is the world. */
export interface Puff { kind: 'dust' | 'slam' | 'wave' | 'rock' | 'splash' | 'shards' | 'chips' | 'burst'; x: number; y: number; z: number; r: number; at: number }

const FEET = 0.9 + EYE_HEIGHT_M;
const HOLLOW_R = 4.4;
/** What a blow of its costs, as shares of the player's health: careless, five or six end it. */
export const HURT = Object.freeze({ slam: 0.22, crush: 0.26, wave: 0.14, sweep: 0.2, rock: 0.15, bolt: 0.17, beam: 0.16, swat: 0.2, foot: 0.07, spit: 0.07 });
const HEAVY = 2.6, NEAR_M = 130, SLEEP_MS = 9000, HEAL_MS = 2500, WAKE_M = 150;
/** The vents blow a rider up to the next terrace; the one who gave them breath is thrown to `to`, metres out from the middle. */
const VENT = Object.freeze({ r: 1.5, everyMs: 700 });
const SPIT = Object.freeze({ reach: 11, swellMs: 900, restMs: 4200, anyMs: 1800, mps: 11, r: 0.7 });

/** A barnacle's shot at this browser's own player, in the shell's frame. */
export interface Spit { from: Xyz; to: Xyz; at: number; ms: number }
export type GiantRun = ReturnType<typeof makeGiant>;

export function makeGiant(deps: MissionDeps<GiantGame>) {
  const { getState, setState, now } = deps;
  const id = 'giant';
  const kit: MissionKit<GiantStory, Site> = missionKit(id, { sanitize, step: stepStory, fresh: FRESH, leads: ['heard', 'seen', 'woke', 'broke', 'ended'] }, deps, changedTo);
  const { record, ask, site, near } = kit;

  const feel = makeFeel(getState);
  const pose = makePose(), want = makePose(), rig = makeRig();
  let placed = false, phys: Colliders | null = null, physics: World | null = null;
  let known: Fight | null = null, skew = 0, begun = -1, beats: Array<readonly [number, () => void]> = [], beat = 0;
  let recent: Act[] = [], aloneSince = 0, deadSince = 0;
  let spatAt = 0, ringed = -1, swept = -1, burnt = 0, footAt = 0, ventAt = 0, shookAt = 0, winAt = 0, toldAt = new Map<string, number>();
  const spits: Spit[] = [], swell = BARNACLES.map(() => 0), restUntil = BARNACLES.map(() => 0);
  const puffs: Puff[] = [], marks: Mark[] = [];
  const pace = new Map<unknown, { x: number; z: number; t: number; vx: number; vz: number }>();
  let onWin: (() => void) | null = null;
  const ear = makeEar(now, deps.mobs);
  let hollow = false, here = 1;
  let spent = false; // it lies as its last fight left it, for as long as anyone here can see it
  let gripped = -1, struckAt = -Infinity;
  let asked = -1, holder = -1; // the slam this browser's pup went for, and may hold
  let framedAt = -Infinity, unseen = false; // this page draws nothing: its player is left alone, as a friend who is away is

  const fight = (): Fight | null => getState().giantFight ?? null;
  /** The leader's clock, as near as this browser knows it. */
  const clock = () => now() + skew;
  const write = (f: Fight | null) => setState({ giantFight: f && { ...f, now: now() } });
  const at = () => { const s = site()!; return { x: s.x, y: s.floor, z: s.z }; };
  const toArena = (p: Xyz) => { const s = site()!; return { x: p.x - s.x, y: p.y - s.floor, z: p.z - s.z }; };
  const toWorld = (p: Flat & { y?: number }) => { const s = site()!; return { x: p.x + s.x, y: (p.y ?? 0) + s.floor, z: p.z + s.z }; };

  // The body's frame, both ways.
  const _m = new Matrix4(), _v = new Vector3(), _turn = new Quaternion();
  const onBody = (p: Xyz): Xyz => { _v.set(p.x, p.y, p.z).applyMatrix4(_m.copy(rig.body).invert()); return { x: _v.x, y: _v.y, z: _v.z }; };
  const offBody = (p: Xyz): Xyz => { _v.set(p.x, p.y, p.z).applyMatrix4(rig.body); return { x: _v.x, y: _v.y, z: _v.z }; };
  const bodyWorld = (p: Xyz) => toWorld(offBody(p));

  const feetOf = (p: Xyz) => toArena({ x: p.x, y: p.y - FEET, z: p.z });
  /** This browser's player: their feet in the arena, on the body, and whether they stand on it, hang from it or neither. */
  const mine = () => {
    const b = getState().playerRigidBodyRef?.current?.translation(), e = me();
    const feet = b ? toArena({ x: b.x, y: b.y - 0.9, z: b.z }) : feetOf(e), q = onBody(feet), { r, a } = shellAt(q.x, q.z), top = hollow && r < 3.2 ? 14.72 : heightAt(r);
    const on = r < 27.6 && q.y > top - 1.3 && q.y < top + 9, hangs = travelPose.mode === 'climb';
    return { alive: e.alive, feet, q, r, a, top, on, hangs, stands: on && !hangs && q.y < top + 0.55 };
  };
  type Mine = ReturnType<typeof mine>;

  const sound = (name: VoiceName, p: Xyz, rate = 1, reach = 60) => { if (near(me(), 220)) { const w = toWorld(p); getState().playSpatialSound?.(name, [w.x, w.y, w.z], rate, reach); } };
  const quake = (p: Flat, weight: number, reach = 90) => { const e = toArena(me()), d = Math.hypot(e.x - p.x, e.z - p.z); if (d < reach) getState().triggerCameraShake?.(weight * (1 - d / reach)); };
  const puff = (kind: Puff['kind'], p: Xyz, r = 1) => { if (puffs.length > 60) puffs.shift(); puffs.push({ kind, ...toWorld(p), r, at: now() }); };
  const face = () => ({ ...offBody({ x: 0, y: -1, z: 26 }) });
  const say = (key: Line, restMs = 20000) => { const t = now(); if (t - (toldAt.get(key) ?? -Infinity) < restMs) return; toldAt.set(key, t); kit.say(key); };

  const say2 = (key: Line, vars: Record<string, unknown>) => { if (kit.here()) getState().addNotification?.(key, 'quest', { vars: vars as never }); };

  /** True when they rolled through it, turned it or held it: such a blow throws nobody (fight/hurts.ts). */
  function hurt(share: number, key: string, from: Flat): boolean {
    const s = getState(), f = fight();
    if (s.isAlive === false) return false;
    const slipped = s.isPlayerInvincible?.() === true;
    fightHurts.stood = false;
    s.damagePlayer?.(Math.max(1, Math.round((s.maxHealth || 100) * share * giantTier(f?.tier ?? 0).damage)), 'Isleback', toWorld({ y: 2, ...from }), `giant-${key}`);
    return slipped || fightHurts.stood;
  }
  /** Throw this player so that they come down at `to`, the arena's frame, `s` seconds from now. */
  function throwTo(m: Mine, to: Flat & { y: number }, s: number, hard = false) {
    if (riding()) dismount();
    const drag = (1 - Math.exp(-0.25 * s)) / 0.25;
    tossPlayer({ x: (to.x - m.feet.x) / drag, y: (to.y - m.feet.y + 0.5 * HOOK.gravity * s * s) / s, z: (to.z - m.feet.z) / drag }, hard);
  }
  const outward = (m: Mine): Flat => { const dx = m.feet.x - pose.x, dz = m.feet.z - pose.z, d = Math.hypot(dx, dz); return d > 1.5 ? { x: dx / d, z: dz / d } : { x: Math.sin(pose.yaw), z: Math.cos(pose.yaw) }; };
  /** Off its back and onto the sand, clear of its feet. */
  function throwOff(m: Mine) {
    const o = outward(m), far = 47;
    let x = pose.x + o.x * far, z = pose.z + o.z * far;
    const r = Math.hypot(x, z);
    if (r > 68) { x *= 68 / r; z *= 68 / r; }
    throwTo(m, { x, z, y: 0 }, 2.1, true);
    getState().triggerCameraShake?.(1.4);
    sound('swing:heavy', m.feet, 0.6, 20);
  }
  /** Down a level: out over the edge of where they stand. */
  function shakeOff(m: Mine) {
    const o = outward(m), d = Math.hypot(m.feet.x - pose.x, m.feet.z - pose.z) + 9.5;
    throwTo(m, { x: pose.x + o.x * d, z: pose.z + o.z * d, y: Math.max(0, m.feet.y - 5) }, 1.0);
    getState().triggerCameraShake?.(1.1);
    say('mission.giant.said.buck', 45000);
  }
  const knock = (m: Mine, from: Flat, mps = 15, up = 8) => { const dx = m.feet.x - from.x, dz = m.feet.z - from.z, d = Math.hypot(dx, dz) || 1; if (riding()) dismount(); tossPlayer({ x: (dx / d) * mps, y: up, z: (dz / d) * mps }); };

  /** A friend's or this player's pup has the claw. */
  function grip(f: Fight) {
    const at = { ...f.aim!, y: 1 }, w = toWorld(at), mine = holder === f.n;
    sound('stormHowl', at, 1, 90);
    for (let i = 0; i < 3; i++) getState().triggerGPUSparks?.({ x: w.x + Math.sin(i * 2.1) * 2, y: w.y + i, z: w.z + Math.cos(i * 2.1) * 2 }, '#8FD8FF', 50, 'lightning');
    quake(at, 1.2, 60);
    if (mine) pet.howlUntil = now() + 1100;
    say2('mission.giant.said.pup', { name: (mine && getState().pup?.name) || { key: 'pup.unnamed' } });
  }

  /** What each act does at each of its moments, on this screen and to its player. */
  function beatsOf(f: Fight): typeof beats {
    const B = BEAT, roar = (rate = 1): void => { sound('crabRoar', face(), rate, 120); quake(pose, 1.2, 140); };
    switch (f.act) {
      case 'rise': return [
        [B.rise.shake, () => { sound('gateOpen', { x: 0, y: 2, z: 0 }, 0.5, 120); quake({ x: 0, z: 0 }, 1.6); }],
        [B.rise.up, () => { sound('crustCrack', { x: 0, y: 2, z: 0 }, 0.5, 120); quake({ x: 0, z: 0 }, 2.4, 120); for (let i = 0; i < 10; i++) { const a = i * 0.63; puff('dust', { x: Math.sin(a) * 31, y: 0.5, z: Math.cos(a) * 28 }, 7); } }],
        [3.0, () => { sound('gateOpen', { x: 0, y: 4, z: 0 }, 0.42, 120); quake({ x: 0, z: 0 }, 1.6, 120); }],
        [B.rise.roar, () => roar(0.92)],
        [B.rise.heave, () => { const m = mine(); if (m.on || m.hangs) throwOff(m); if (near(me(), NEAR_M)) kit.card('mission.giant.card.wake'); }],
        [B.rise.heave + 0.35, () => {
          kit.film([{ from: { x: -7, h: 2.2, z: 63 }, to: { x: 5, h: 3.4, z: 57 }, look: { x: 0, h: 11, z: 20 }, lookTo: { x: 0, h: 14, z: 18 }, ms: 2600, title: 'giant.name' }]);
          const it = giantTier(f.tier), last = giantTier(f.tier - 1);
          if (f.tier) say2(it.tricks.length > last.tricks.length ? 'giant.again.stronger' : 'giant.again.tougher', { name: it.name });
        }],
      ];
      case 'slam': return [
        [0.1, () => sound('crabStep', face(), 0.6, 80)],
        [B.slam.hit, () => {
          const p = f.aim!, m = mine(), d = Math.hypot(m.feet.x - p.x, m.feet.z - p.z);
          sound('slam', { ...p, y: 0.5 }, 0.55, 110); quake(p, 2.6);
          puff('slam', { ...p, y: 0.2 }, REACH.slam + 2); feel.crashes(toWorld(p), d);
          // Out to the side, or the claw that lies there now would lie on them; its arm costs whoever ran in under it less than its mark.
          const off = underClaw(f, m.feet);
          if (!m.on && m.feet.y < 3.5 && (d < REACH.slam || off.under)) { hurt(d < REACH.slam ? HURT.slam : HURT.foot, 'slam', p); knock(m, { x: m.feet.x - off.x, z: m.feet.z - off.z }); }
        }],
      ];
      case 'sweep': return [[0.2, () => sound('crabRoar', face(), 1.35, 90)], [B.sweep.from, () => sound('swing:heavy', face(), 0.4, 80)]];
      case 'stomp': return [
        [0.1, () => sound('crabRoar', face(), 1.2, 90)],
        [B.stomp.hit, () => {
          sound('slam', { ...at0(), y: 0.5 }, 0.45, 130); quake(pose, 3, 110); feel.crashes(toWorld(at0()), 13);
          for (let i = 0; i < 12; i++) { const a = i * 0.524; puff('wave', { x: pose.x + Math.sin(a) * 30, y: 0.3, z: pose.z + Math.cos(a) * 28 }, 5); }
        }],
      ];
      case 'volley': return f.spots.flatMap((p, i) => {
        const out = B.volley.first + i * B.volley.every;
        return [[out, () => sound('hurl', face(), 0.7, 70)] as const, [out + B.volley.fly, () => land({ ...p }, 'rock', REACH.rock, HURT.rock)] as const];
      }).sort((a, b) => a[0] - b[0]);
      case 'storm': return f.spots.map((p, i) => [B.storm.first + i * B.storm.every, () => land({ ...p }, 'bolt', REACH.bolt, HURT.bolt)] as const);
      case 'beam': return [[0.05, () => sound('rune', bodyTop(), 0.5, 110)], [B.beam.warn, () => { sound('magicExplosion', bodyTop(), 0.6, 110); quake(pose, 0.8, 140); }]];
      case 'buck': return [
        [0.05, () => { sound('gateOpen', { ...at0(), y: 8 }, 0.9, 70); shudderFelt(); }],
        [B.buck.throw, () => { sound('slam', { ...at0(), y: 8 }, 0.7, 70); quake(pose, 1.6, 60); const m = mine(); if (m.stands) shakeOff(m); }],
      ];
      case 'swat': return [
        [0.1, () => sound('crabStep', face(), 0.7, 80)],
        [B.swat.hit, () => {
          const p = { x: f.aim!.x, y: shellTop(f.aim!.x, f.aim!.z), z: f.aim!.z }, w = offBody(p), m = mine();
          sound('slam', w, 0.75, 80); quake(w, 2, 60); puff('chips', w, 4);
          if (m.on && Math.hypot(m.q.x - p.x, m.q.z - p.z) < REACH.swat && m.q.y < p.y + 4) { if (!hurt(HURT.swat, 'swat', w)) shakeOff(m); }
        }],
      ];
      case 'reel': return [
        [0, () => { sound('crabRoar', face(), 1.15, 140); quake(pose, 1.6, 120); }],
        [B.reel.throw, () => { const m = mine(); if (m.on || m.hangs) throwOff(m); }],
      ];
      case 'topple': return [
        [0, () => sound('crabRoar', face(), 1.45, 120)],
        [B.topple.down, () => { sound('slam', { ...at0(), y: 0.5 }, 0.5, 130); quake(pose, 2.6, 110); puff('wave', { ...at0(), y: 0.3 }, 12); kit.say('mission.giant.said.down'); }],
      ];
      case 'settle': return f.crystal > 3 ? [
        [0, () => { sound('crabRoar', face(), 0.7, 160); quake(pose, 2, 140); }],
        // It lies down with the gold running through it: seen from the beach, then from the sky as its crown opens.
        [0.9, () => kit.film([
          { from: { x: 24, h: 3, z: 58 }, to: { x: 14, h: 5, z: 60 }, look: { x: 0, h: 12, z: 14 }, lookTo: { x: 0, h: 8, z: 14 }, ms: 3300 },
          { from: { x: -44, h: 34, z: 46 }, to: { x: -20, h: 31, z: 34 }, look: { x: 0, h: 9, z: 4 }, lookTo: { x: 0, h: 13, z: 0 }, ms: 3400 },
        ])],
        [B.settle.flat, () => { sound('gateOpen', { x: 0, y: 1, z: 0 }, 0.45, 120); quake(pose, 2, 100); for (let i = 0; i < 10; i++) { const a = i * 0.63; puff('dust', { x: Math.sin(a) * 31, y: 0.5, z: Math.cos(a) * 28 }, 6); } }],
        [B.settle.open, () => { sound('gateOpen', bodyTop(), 1.1, 60); sound('missionWon', bodyTop(), 1, 80); }],
      ] : [];
      default: return [];
    }
  }
  const at0 = (): Xyz => ({ x: pose.x, y: 0, z: pose.z });
  const bodyTop = (): Xyz => offBody({ x: 0, y: 19, z: 0 });
  const shudderFelt = () => { const m = mine(); if (m.on || m.hangs) { getState().triggerCameraShake?.(0.8); say('mission.giant.said.hold', 60000); } };
  /** Something comes down on the sand at `p`. */
  function land(p: Flat, kind: 'rock' | 'bolt', r: number, share: number) {
    const m = mine();
    sound(kind === 'rock' ? 'stoneLand' : 'magicExplosion', { ...p, y: 0.5 }, kind === 'rock' ? 0.9 : 1.2, 60);
    puff(kind === 'rock' ? 'rock' : 'burst', { ...p, y: 0.2 }, r);
    quake(p, 1.1, 45);
    if (!m.on && m.feet.y < 4 && Math.hypot(m.feet.x - p.x, m.feet.z - p.z) < r) { if (!hurt(share, kind, p)) knock(m, p, 10, 7); }
  }

  /** Its shell can come round a player: under a climber as it bucks, or where a world opens on one who was left standing on
   *  the hill. A shell has no way out from inside, so they are set on top of it. */
  function swallowed(m: Mine, asleep = false) {
    if (m.r > 26 || m.top - m.q.y < 0.5 || (!asleep && m.q.y < 0.5) || !physics || !getState().playerRigidBodyRef?.current) return false;
    const p = offBody({ x: m.q.x, y: m.top + 0.15, z: m.q.z });
    placeBody(physics, getState().playerRigidBodyRef!.current!, toWorld({ ...p, y: p.y + 0.9 }));
    return true;
  }

  /** The crab is as solid as it looks: whoever its belly would come down on is pushed out from under it. */
  function clear(m: Mine, f: Fight, s: number) {
    if (m.on || m.r > 27.3 || m.q.y > 0) return;
    let belly = -2.2;
    for (let i = 1; i < BELLY.length; i++) { const [r0, y0] = BELLY[i - 1]!, [r1, y1] = BELLY[i]!; if (m.r <= r0 && m.r >= r1) belly = y1 + (y0 - y1) * ((m.r - r1) / (r0 - r1)); }
    // From the sand under them: a jump is not the belly coming down. Only one whose own waist is past it is in the shell, however they came there.
    const room = belly - (m.q.y > belly - 1 ? m.q.y : Math.min(m.q.y, onBody({ ...m.feet, y: 0 }).y)), falls = (f.act === 'stomp' && s > BEAT.stomp.hit - 0.32 && s < BEAT.stomp.hit + 0.4) || (f.act === 'topple' && s < BEAT.topple.down + 0.3);
    if (room > 2.15 && !falls) return;
    const o = outward(m), d = Math.hypot(m.feet.x - pose.x, m.feet.z - pose.z);
    if (f.act === 'stomp' && s > BEAT.stomp.hit - 0.1 && s < BEAT.stomp.hit + 0.4 && begun !== swept) { swept = begun; hurt(HURT.crush, 'crush', pose); }
    if (room < 1.3 && physics && getState().playerRigidBodyRef?.current) {
      const w = toWorld({ x: pose.x + o.x * 33, z: pose.z + o.z * 33, y: 1 });
      placeBody(physics, getState().playerRigidBodyRef!.current!, w);
      tossPlayer({ x: o.x * 14, y: 4, z: o.z * 14 });
    } else {
      // A shove for each frame of it and down again at once, so that they come to rest by its rim; it only crouches slower than it falls.
      const mps = Math.min(falls ? 105 : 42, Math.max(24, (33 - d) * 3.2));
      tossPlayer({ x: o.x * mps, y: 1.5 - m.feet.y * 8, z: o.z * mps });
    }
  }

  /** A grown pup by its player's side goes for a claw stuck in the sand, and holds it there. */
  function sendPup(f: Fight, s: number, m: Mine) {
    const to = f.aim, grown = getState().pup?.stage === 3 && pet.placed && m.alive && !riding();
    if (!to || !grown || !clawDown(f, s) || (f.held && holder !== begun)) { petErrand.at = null; return; }
    const claw = toWorld({ ...to, y: 0 });
    petErrand.at ??= () => (fight()?.act === 'slam' ? claw : null);
    if (f.held || asked === begun || Math.hypot(pet.x - claw.x, pet.z - claw.z) > STAGES[3].reach + 2.5) return;
    asked = begun;
    if (request('giant.pup', {})) holder = begun;
  }

  /** What goes on in between the beats, against this browser's player. */
  function trouble(f: Fight, s: number) {
    let m = mine();
    const t = now();
    if (swallowed(m)) m = mine();
    sendPup(f, s, m);
    if (!m.on || !m.alive) swell.fill(0); // or it would wait for whoever comes back up, wherever they do
    if (!m.alive) return;
    clear(m, f, s);
    const d = Math.hypot(m.feet.x - pose.x, m.feet.z - pose.z);
    const wave = waveAt(f, s);
    if (wave !== null && ringed !== begun && !m.on && !m.hangs && Math.abs(d - wave) < REACH.wave && m.feet.y < REACH.waveHigh) { ringed = begun; if (!hurt(HURT.wave, 'wave', pose)) knock(m, pose, 9, 7); }
    const b = sweepAt(f, s);
    if (b !== null && swept !== begun && !m.on && !m.hangs && m.feet.y < 4.5 && d > REACH.sweepIn && d < REACH.sweepOut) {
      const off = wrapAngle(Math.atan2(m.feet.x - pose.x, m.feet.z - pose.z) - pose.yaw);
      if (Math.abs(Math.abs(off) - Math.max(0, b)) < 0.16) { swept = begun; if (!hurt(HURT.sweep, 'sweep', pose)) knock(m, pose, 14, 9); }
    }
    const beam = beamAt(f, s);
    if (beam && t - burnt > 700 && !m.on && Math.hypot(m.feet.x - beam.x, m.feet.z - beam.z) < REACH.beam && m.feet.y < 6) { burnt = t; if (!hurt(HURT.beam, 'beam', beam)) knock(m, beam, 7, 5); }
    for (const p of rig.thuds) {
      if (t - footAt > 90) { footAt = t; sound('crabStep', { ...p, y: 0.5 }, 0.55 + 0.1 * Math.sin(p.x), 70); }
      puff('dust', { ...p, y: 0.2 }, 3); quake(p, 0.7, 40);
      if (!m.on && m.feet.y < 2.5 && Math.hypot(m.feet.x - p.x, m.feet.z - p.z) < 2.6) { if (!hurt(HURT.foot, 'foot', p)) knock(m, p, 11, 6); }
    }
    if (m.on) aboard(m, f, t);
    // Pulled loose with someone on it, the claw throws them up onto its back.
    if (f.act === 'slam' && s >= looseAt(f) && s < looseAt(f) + 0.4 && shookAt !== begun && !m.on && !m.hangs && onClaw(m)) {
      shookAt = begun;
      const a = ARMS[f.arm]!.a, p = offBody(shellPoint(20, 8.6, a));
      throwTo(m, p, 1.25);
      say('mission.giant.said.flung', 60000);
    }
  }
  const segment = (i: number, name: 'upper' | 'fore' | 'claw', p: Xyz, long: number): number => {
    _v.set(p.x, p.y, p.z).applyMatrix4(_m.copy(rig.body).multiply(rig.limbs[`arm${i as 0 | 1}_${name}`]).invert());
    return Math.hypot(_v.x, _v.y - Math.min(long, Math.max(0, _v.y)), _v.z);
  };
  const onClaw = (m: Mine): boolean => {
    const i = fight()?.arm ?? 0;
    return m.feet.y > 1 && Math.min(segment(i, 'claw', m.feet, 12.5), segment(i, 'fore', m.feet, 13), segment(i, 'upper', m.feet, 11)) < 4.4;
  };

  /** On its back: the barnacles' shots, and the vents that broken ones are. */
  function aboard(m: Mine, f: Fight, t: number) {
    BARNACLES.forEach((b, i) => {
      const p = footOf(b), d = Math.hypot(m.q.x - p.x, m.q.y - p.y, m.q.z - p.z);
      if (!f.buds[i]) {
        if (m.stands && d < VENT.r && t - ventAt > VENT.everyMs) {
          ventAt = t;
          const up = b.r > 14 ? 11.4 : 6.0;
          throwTo(m, offBody(shellPoint(up, heightAt(up), b.a)), 1.3);
          sound('splash', offBody(p), 0.8, 30); puff('splash', offBody(p), 1.6);
        }
        swell[i] = 0;
        return;
      }
      const fast = giantTier(f.tier).tricks.includes('spitfast') ? 0.5 : 1;
      if (swell[i]) {
        if (t - swell[i]! < SPIT.swellMs) return;
        swell[i] = 0; spatAt = t; restUntil[i] = t + SPIT.restMs * fast;
        const from = { x: p.x, y: p.y + 1.3, z: p.z }, to = { x: m.q.x, y: m.q.y + 0.9, z: m.q.z };
        spits.push({ from, to, at: t, ms: (Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / SPIT.mps) * 1000 });
        sound('hurl', offBody(p), 1.5, 26);
      } else if (d < SPIT.reach && m.r > CROWN_R && t > restUntil[i]! && t - spatAt > SPIT.anyMs * fast && !swell.some(Boolean) && Math.abs(m.q.y - p.y) < 5 && f.act !== 'reel' && f.act !== 'rise' && f.act !== 'settle') swell[i] = t;
    });
  }
  const flySpits = (m: Mine, t: number) => {
    for (let i = spits.length - 1; i >= 0; i--) {
      const p = spits[i]!, k = (t - p.at) / p.ms;
      if (k < 1) continue;
      spits.splice(i, 1);
      puff('splash', offBody(p.to), 0.8);
      if (m.alive && Math.hypot(m.q.x - p.to.x, m.q.y + 0.9 - p.to.y, m.q.z - p.to.z) < SPIT.r + 0.5) hurt(HURT.spit, 'spit', offBody(p.from));
    }
  };

  // --- what the leader decides ---------------------------------------------------------------------------------------------
  const crowd = (): { all: Foe[]; near: number; dead: number } => {
    let n = 0, dead = 0;
    const all: Foe[] = [], t = now();
    for (const p of players()) {
      if (!near(p, NEAR_M)) continue;
      n++;
      if (!p.alive || p.away || (p.self && unseen)) { if (!p.alive) dead++; continue; }
      const f = feetOf(p), q = onBody(f), { r } = shellAt(q.x, q.z), on = r < 27.6 && q.y > shellTop(q.x, q.z) - 1.3;
      const was = pace.get(p.id), dt = was ? (t - was.t) / 1000 : 0;
      if (!was) pace.set(p.id, { x: f.x, z: f.z, t, vx: 0, vz: 0 });
      else if (dt > 0.12) pace.set(p.id, { x: f.x, z: f.z, t, vx: (f.x - was.x) / dt, vz: (f.z - was.z) / dt });
      const v = pace.get(p.id)!, quick = Math.hypot(v.vx, v.vz), cap = quick > 14 ? 14 / quick : 1;
      all.push({ x: f.x, z: f.z, on, r: on ? r : Infinity, shell: on ? { x: q.x, z: q.z } : null, mps: { x: v.vx * cap, z: v.vz * cap } });
    }
    return { all, near: n, dead };
  };
  function change(f: Fight, next: Parameters<typeof begin>[1], where?: Stand) {
    recent = [f.act, ...recent].slice(0, 6);
    write(begin(f, next, where ?? standAt(f, into(f, clock())), now()));
  }
  function direct() {
    const f = fight();
    if (!f || !leadsWorld()) return;
    const t = now(), c = crowd(), s = into(f, t), many = players().length;
    // Whoever has just come in took the fight as it was last written: they are told what time it is.
    if (many !== here) { here = many; write(f); return; }
    if (c.near) aloneSince = t; else aloneSince ||= t;
    if (c.all.length || !c.near) deadSince = 0; else deadSince ||= t;
    if (deadSince && t - deadSince > HEAL_MS && (f.hp < f.full || f.crust < CRUST) && f.crystal < 4) write({ ...f, hp: f.full, crust: CRUST });
    if (f.act === 'settle') { if (s >= f.len) write(null); return; }
    if (t - aloneSince > SLEEP_MS) { change(f, { act: 'settle', len: BEAT.settle.len, to: { x: 0, z: 0, yaw: 0 } }); return; }
    // A swat that comes down on its own crown costs it more than the player.
    if (f.act === 'swat' && s >= BEAT.swat.hit && f.aim && !f.held && Math.hypot(f.aim.x, f.aim.z) < CROWN_R - 1) { strike({ ...f, held: true }, { what: 'crystal', n: OWN_GOAL }); return; }
    if (!over(f, t)) return;
    const end = standAt(f, f.len);
    change(f, nextAct(f, end, c.all, recent), end);
  }

  const BLOWS = ['crystal', 'bud', 'claw', 'eye', 'beam'] as const;
  interface Blow { what: (typeof BLOWS)[number]; n: number; i?: number | undefined; crack?: boolean }
  /** A blow lands on the leader's giant. */
  function strike(f: Fight, b: Blow) {
    const t = now(), s = into(f, t);
    if (f.act === 'settle' || f.act === 'rise') return;
    if (b.what === 'crystal') {
      if (f.crystal > 3 || f.act === 'reel') { write(f); return; }
      if (f.crust > 0) { const crust = b.crack ? 0 : Math.max(0, f.crust - b.n); write({ ...f, crust: crust < 0.05 ? 0 : crust }); return; }
      const hp = f.hp - Math.min(b.n, f.full / 6);
      if (hp > 0.01) { write({ ...f, hp }); return; }
      const next = f.crystal + 1;
      ask('broke', f.crystal);
      const full = crystalBlows(next, f.tier, crowd().near), broken: Fight = { ...f, crystal: next, crust: CRUST, hp: next > 3 ? 0 : full, full };
      change(broken, next > 3 ? { act: 'settle', len: BEAT.settle.len, to: { x: 0, z: 0, yaw: 0 } } : { act: 'reel', len: BEAT.reel.len, arm: f.arm });
    } else if (b.what === 'bud') {
      const i = b.i ?? -1, left = f.buds[i];
      if (left) write({ ...f, buds: f.buds.map((n, k) => (k === i ? Math.max(0, n - b.n) : n)) });
    } else if (b.what === 'claw') {
      if (!clawDown(f, s)) return;
      const claw = f.claw - b.n;
      if (claw > 0) write({ ...f, claw }); else change(f, { act: 'topple', len: BEAT.topple.len, arm: f.arm });
    } else if (b.what === 'beam') {
      if (f.act === 'beam' && s >= BEAT.beam.warn) change({ ...f, crust: 0 }, { act: 'topple', len: BEAT.topple.len, arm: f.arm });
    } else if (b.what === 'eye' && f.n - f.wink >= 6 && ((f.act === 'slam' && s < BEAT.slam.hit - 0.15) || (f.act === 'volley' && s < BEAT.volley.first) || (f.act === 'beam' && s < BEAT.beam.warn) || (f.act === 'sweep' && s < BEAT.sweep.from))) {
      change({ ...f, wink: f.n }, { act: 'stand', len: 1.6 });
    }
  }
  onAct('giant.blow', (a, by) => {
    const f = fight(), what = BLOWS.find((b) => b === a?.what), n = a?.n;
    if (!f || !site() || !near(by, NEAR_M) || !what || !isNumber(n) || n < 0 || n > 8) return;
    strike(f, { what, n, i: isNumber(a?.i) ? a.i : undefined, crack: a?.crack === true });
  });
  onAct('giant.pup', (_a, by) => {
    const f = fight(), s = f ? into(f, now()) : 0;
    // It lets go in the end, and not every claw is one it can catch.
    if (!f || f.act !== 'slam' || f.held || s > looseAt(f) - 0.15 || !near(by, NEAR_M) || recent.slice(0, 4).filter((a) => a === 'slam').length > 0) return;
    write({ ...f, held: true, len: f.len + 3.6 });
  });
  onAct('giant.wake', (_a, by) => { if (!mapped() && near(by, 40)) wakeUp(); });
  function wakeUp() {
    const r = record();
    if (fight() || r.open || !site() || !rested()) return;
    recent = []; aloneSince = now(); deadSince = 0;
    // Nothing else is left on the island: it is about to come up through the sand.
    for (const e of [...deps.mobs()]) if (!e.isAlly && !e.isNPC && near(e.position, 80)) deps.remove(e);
    ask('woke');
    write(wakeFight(now(), r.beaten, r.broken, Math.max(1, players().filter((p) => near(p, NEAR_M)).length)));
  }
  const mapDug = () => (getState().missions?.maps as { done?: unknown } | undefined)?.done === true;
  /** The giant is the last of the story: till every place is mended and the dragon has fallen its hill is a hill, and the X on it
   *  the pirates' (missions/maps). One woken before its time sleeps on till then, as it was left; one beaten stays beaten, and one that
   *  fights is awake whatever the story says: a friend's world may be led by an older page. */
  const mapped = () => !fight() && !record().beaten && !kit.due();
  let dug: boolean | null = null;
  function changed() {
    kit.changed();
    const was = dug;
    dug = mapDug();
    if (dug && was === false && leadsWorld() && !record().woke && !mapped() && players().some((p) => p.alive && near(p, 40))) wakeUp();
  }
  const rested = () => giantAwakens({ beaten: record().beaten, lastNight: record().lastNight ?? undefined, nightCount: getState().nightCount ?? 0 });

  function changedTo(before: GiantStory, after: GiantStory) {
    const won = (k: 'heard' | 'seen' | 'done' | 'open') => after[k] && !before[k];
    if (won('heard') && !after.seen) kit.announce();
    if (won('seen') && !after.woke) kit.card('mission.giant.card.seen');
    if (after.broken > before.broken && !after.open && kit.here()) { kit.pay({ xp: 120 }); kit.say(`mission.giant.said.left.${(3 - after.broken) as 0 | 1 | 2}`); }
    if (won('open')) { kit.pay({ xp: 300 }); if (kit.here()) { GameMethods.powers?.won('giant'); setState({ missionCard: { id: 'mission.giant.card.won', at: now(), grand: true } }); } }
    if (before.open && !after.open) {
      // The first is the game's own treasure; the rest are a rematch's prize.
      const { reward } = giantTier(after.beaten - 1);
      kit.pay({ xp: reward.xp, coins: reward.coins });
      for (const [item, n] of reward.items) for (let i = 0; i < n; i++) kit.pay({ item });
      sound('missionWon', { x: 0, y: 16, z: 0 }, 1, 80);
      feel.taken(bodyWorld({ x: 0, y: 15.6, z: 0 }));
      const told = kit.due(); // the last of the story, or taken before its time by an older version of it
      kit.unveil({ x: 0, h: 14.72, z: 0 }, won('done') && told ? 'mission.giant.treasure' : 'mission.giant.treasure.again', Math.PI / 2); // from behind whoever took it, it rose in the lens
      if (won('done')) { if (told && leadsWorld() && !kit.here()) getState().markGameWon?.(); for (const item of ['Star Fragment', 'Diamond', 'Diamond'] as const) kit.pay({ item }); if (told && kit.here()) winAt = now() + 4400; } else kit.say('mission.giant.said.again');
    }
  }

  // --- the frame -------------------------------------------------------------------------------------------------------------
  /** The next pose of the giant, before the player moves (game/movingGround.ts). */
  function step(dt: number) {
    if (!site()) return;
    const f = fight(), t = clock();
    if (f !== known) { if (f && known && f.tier === known.tier) turned(known, f); skew = f && !leadsWorld() ? f.now - now() : 0; known = f; }
    // Its crown stays open over whoever took the treasure until they have climbed out.
    if (record().open) hollow = true; else if (hollow && (f || !players().some((p) => { const q = near(p, 40) && onBody(feetOf(p)); return q && Math.hypot(q.x, q.z) < HOLLOW_R && q.y > 10; }))) hollow = false;
    if (record().open) spent = true; else if (spent && (f || !near(me(), 400))) spent = false;
    const s = f ? into(f, clock()) : 0, open = hollow;
    poseOf(f, s, t, want, open);
    if (!placed) { copyPose(pose, want); rig.plant(pose); placed = true; } else lean(pose, want, 1 - Math.exp(-want.quick * dt));
    rig.step(pose, dt);
    const down = !!f && clawDown(f, s) && s > BEAT.slam.hit + 0.12;
    phys?.write(rig, at(), { arms: [down && f.arm === 0, down && f.arm === 1], legs: pose.sunk < 0.02, crystal: broken(), crowned: pose.crown > 0.5 });
    if (!f) { begun = -1; asked = holder = -1; petErrand.at = null; spits.length = 0; swell.fill(0); if (phys && near(me(), 34)) swallowed(mine(), true); return; }
    if (unseen) { direct(); return; }
    if (f.held && f.act === 'slam' && gripped !== f.n) { gripped = f.n; grip(f); }
    if (f.n !== begun) { begun = f.n; beats = beatsOf(f); beat = 0; while (beat < beats.length && s - beats[beat]![0] > 0.8) beat++; }
    while (beat < beats.length && s >= beats[beat]![0]) beats[beat++]![1]();
    trouble(f, s);
    flySpits(mine(), now());
    direct();
  }
  const frame = (dt: number) => { framedAt = now(); unseen = false; step(dt); };

  /** How hard a swing of this player's lands, in light blows of a plain sword: a better blade counts, a little. */
  const might = (heavy: boolean) => { const s = getState(), base = Number(getWeaponBaseDamage(s.equipment?.weapon as never, s.weaponTemper as never)) || 8; return (heavy ? HEAVY : 1) * Math.min(2, Math.max(0.7, Math.sqrt(base / 20))); };
  /** What a blow from `p` along `dir`, the world's, would meet within `reach`. */
  function aimed(p: Xyz, dir: Xyz, reach = 3.4): { what: 'crystal' | 'bud' | 'claw'; i?: number; at: Xyz } | null {
    const f = fight();
    if (!f || !site() || !near(p, 90)) return null;
    const q = onBody(toArena(p)), e = _v.set(dir.x, dir.y, dir.z).transformDirection(_m.copy(rig.body).invert()), dx = e.x, dy = e.y, dz = e.z;
    const meets = (foot: Xyz, h: number, wide: number): Xyz | null => {
      const x = foot.x - q.x, z = foot.z - q.z, d = Math.hypot(x, z), y = Math.min(foot.y + h, Math.max(foot.y, q.y + dy * d));
      if (d - wide > reach || Math.abs(y - q.y - dy * Math.min(d, 2)) > 2.4) return null;
      if (d > wide + 0.5 && (x * dx + z * dz) / (d * (Math.hypot(dx, dz) || 1)) < 0.35) return null;
      const k = d > 0.1 ? Math.max(0, d - wide) / d : 0;
      return { x: q.x + x * k, y, z: q.z + z * k };
    };
    if (f.crystal < 4) { const c = CRYSTALS[f.crystal], hit = meets(crystalFoot(f.crystal), c?.h ?? 5, c ? c.wide : 1.6); if (hit) return { what: 'crystal', at: hit }; }
    for (const [i, b] of BARNACLES.entries()) { if (!f.buds[i]) continue; const hit = meets(footOf(b), 1.6, 0.9); if (hit) return { what: 'bud', i, at: hit }; }
    if (clawDown(f, into(f, clock()))) {
      const a = toArena(p), k = 2;
      const tip = { x: a.x + dir.x * k, y: a.y + dir.y * k, z: a.z + dir.z * k };
      if (Math.min(segment(f.arm, 'claw', tip, 12.5), segment(f.arm, 'fore', tip, 13)) < 4.0) return { what: 'claw', at: onBody(tip) };
    }
    return null;
  }
  /** A blow of this player's lands: seen, heard and felt here, counted by the leader. */
  function land_(what: Blow['what'], n: number, w: Xyz, i?: number, dir?: Xyz) {
    const f = fight()!, crusted = what === 'crystal' && f.crust > 0, heavy = n > 2;
    feel.lands(crusted ? 'crust' : what, heavy, w, dir);
    puff(crusted || what === 'claw' ? 'chips' : what === 'bud' ? 'splash' : 'shards', toArena(w), heavy ? 1.9 : 1);
    struckAt = now();
    request('giant.blow', { what, n: Math.round(n * 100) / 100, i, crack: crusted && heavy && hasPower('toll', getState() as GameState) });
    return true;
  }
  /** What a move of the fight's state shows on every screen: a crystal laid bare, or gone. */
  function turned(was: Fight, f: Fight) {
    const at = (n: number) => { const c = crystalFoot(n); return bodyWorld({ ...c, y: c.y + 2 }); }, far = (w: Xyz) => { const e = me(); return Math.hypot(e.x - w.x, e.y - w.y, e.z - w.z); };
    if (f.crystal > was.crystal) {
      const w = at(was.crystal), a = toArena(w);
      feel.shatters(w, far(w), f.crystal > 3);
      for (let i = 0; i < 5; i++) puff('shards', { x: a.x + Math.sin(i * 1.26) * 1.2, y: a.y + (i % 3), z: a.z + Math.cos(i * 1.26) * 1.2 }, 2.6);
    } else if (was.crust > 0 && f.crust <= 0) { const w = at(f.crystal); feel.bared(w, far(w)); puff('chips', toArena(w), 3); }
  }

  /** The ending has not been answered: the page went in front of it, a friend took the treasure while its host was elsewhere, or
   *  something of the story was still to do when it was taken. */
  const owes = () => { const s = getState(); return leadsWorld() && record().owed && kit.due() && !s.endingPending && !s.missionShot && s.isAlive !== false && ear.ready(true, 6000); };

  /** How many of its crystals are gone, and which of its coats it wears (tiers.ts), as it is seen. */
  const broken = () => fight()?.crystal ?? (spent ? ALL_CRYSTALS : record().broken);
  const tier = () => fight()?.tier ?? record().beaten - (spent ? 1 : 0);

  const chestAt = () => (record().open ? { x: 0, y: 14.72, z: 0 } : CHEST);
  const byChest = (m: Mine) => { const c = chestAt(); return !fight() && !mapped() && (record().open || !hollow) && Math.hypot(m.q.x - c.x, m.q.z - c.z) < 3.4 && Math.abs(m.q.y - c.y) < 3; };

  const deck: Deck = {
    // A friend's own giant stands where the leader's does, and not where this one stood a tenth of a second ago.
    deckPlace() {
      if (!site() || !fight() || !near(me(), NEAR_M)) return null;
      const m = mine();
      return m.on || (m.hangs && m.r < 29) ? { ...m.q, yaw: (getState().gameCamera?.rotation.y ?? 0) - pose.yaw, on: 'giant' } : null;
    },
    onShip: (p, out) => { const w = bodyWorld(p); return out.set(w.x, w.y, w.z); },
    hull: () => ({ yaw: pose.yaw, rudder: 0 }),
    get turn() { return _turn.setFromRotationMatrix(rig.body); },
  };

  return {
    id, site, record, ask, changed, mapped, deck, broken, tier, wake: WAKE_M,
    /** The island is its own from the moment the map has been followed, though it lies in the pirates' sea: its sand, and round a
     *  fight as far as that reaches. The nearest secret island, 185 m off, is the maps'. */
    claims: () => { const f = fight() !== null; return !!site() && !mapped() && near(me(), (f ? WAKE_M : 115) + (kit.here() ? 20 : 0)); }, pose, rig, fight, puffs, spits, swell, chestAt,
    clock, bodyWorld,
    into: () => { const f = fight(); return f ? into(f, clock()) : 0; },
    marks: () => { const f = fight(); return f ? marksOf(f, marks) : (marks.length = 0, marks); },
    /** The crystal that is next, in the shell's frame, and how far the stomp's wave has run. */
    target: () => crystalFoot(fight()?.crystal ?? record().broken),
    wave: () => { const f = fight(); return f ? waveAt(f, into(f, clock())) : null; },
    /** Its crown stands open: the treasure lies in it, or whoever took it still stands there. */
    hollow: () => hollow,
    /** 1 as this player's blow lands on it, gone in a third of a second. */
    jolt: () => Math.exp(-(now() - struckAt) / 110),
    awake: () => fight() !== null, beaten: () => record().beaten,
    middle: () => { const s = site(); return s ? { x: s.x, z: s.z } : null; },
    /** The scene's: the bodies, in this physics world. Answers the way to take them out. */
    attach(world: World, rapier: Parameters<typeof makeColliders>[1]) {
      phys = makeColliders(world, rapier, frame);
      physics = world;
      placed = false;
      step(0);
      phys.jump();
      return () => { phys?.remove(); phys = null; physics = null; };
    },
    attached: () => phys !== null,
    colliders: () => phys,
    /** A frame with nothing of it in the physics: only its picture, from afar. */
    step: frame,
    onWin(cb: (() => void) | null) { onWin = cb; },

    goal(): Line | null {
      const r = record(), f = fight();
      if (!site()) return null;
      const m = mine();
      if (r.open) return m.on && m.r < 6 ? 'mission.giant.go.treasure' : 'mission.giant.go.back';
      if (!f) {
        if (r.done && !rested()) return m.on ? 'giant.again.asleep' : null;
        if (byChest(m)) return r.done ? 'mission.giant.go.again' : 'mission.giant.go.open';
        return r.done ? 'giant.again.ready' : m.on || m.hangs ? 'mission.giant.go.top' : 'mission.giant.go.hill';
      }
      if (f.act === 'rise') return 'mission.giant.go.rise';
      if (f.act === 'settle') return null;
      if (m.on) return m.r > CROWN_R + 1 ? 'mission.giant.go.up' : f.crust > 0 ? 'mission.giant.go.crack' : f.crystal > 2 ? 'mission.giant.go.heart' : 'mission.giant.go.strike';
      return clawDown(f, into(f, clock())) ? 'mission.giant.go.claw' : f.act === 'topple' || (f.act === 'stomp' && into(f, clock()) > BEAT.stomp.hit) ? 'mission.giant.go.low' : 'mission.giant.go.climb';
    },
    use() {
      if (!site() || !kit.here()) return false;
      const m = mine();
      if (!byChest(m)) return false;
      if (record().open) return ask('treasure', getState().nightCount ?? 0);
      if (!rested()) { kit.say('giant.again.asleep'); return true; }
      return request('giant.wake', {});
    },
    /** The hill it sleeps as, for the pup at its player's heels and whatever else walks there. */
    stepsAt(x: number, z: number, feet: number) {
      const s = site();
      if (!s || fight() || Math.abs(x - s.x) > 32 || Math.abs(z - s.z) > 32) return null;
      const { r } = shellAt(x - s.x, z - s.z), top = hollow && r < 3.2 ? 14.72 : heightAt(r);
      if (top === -Infinity) return null;
      // A cliff is a wall from its foot, and not a slope that steps up it a hand's breadth at a time.
      return r > 3.2 && s.floor + heightAt(r - 0.4) - feet > 1.4 ? Infinity : s.floor + top;
    },
    swing(p: Xyz, dir: Xyz, heavy = false) {
      const f = fight();
      if (!f || !site()) return false;
      const hit = aimed(p, dir);
      if (hit) return land_(hit.what, might(heavy), bodyWorld(hit.at), hit.i, dir);
      // Its own light, met by the glass that keeps the sun.
      const beam = beamAt(f, into(f, clock())), a = toArena(p);
      if (beam && (hasPower('mirror', getState() as never) || hasPower('sunstone', getState() as never)) && Math.hypot(beam.x - a.x, beam.z - a.z) < 7) { kit.say('mission.giant.said.mirror'); return land_('beam', 1, bodyWorld(crystalFoot(f.crystal))); }
      return false;
    },
    /** A thumb screen's only button for `use`. */
    offer: (): Line | null => (site() && kit.here() && byChest(mine()) && (record().open || rested()) ? 'act.chest' : null),
    bellAhead: (p: Xyz, dir: Xyz) => aimed(p, dir) !== null || (site() && near(p, 60) && mine().on ? true : false),
    struckBySpell(w: Xyz, weight = 1) {
      const f = fight();
      if (!site() || !near(w, 100)) return false;
      const p = toArena(w), q = onBody(p), r = shellAt(q.x, q.z).r;
      if (f && f.crystal < 4) {
        const c = crystalFoot(f.crystal), h = CRYSTALS[f.crystal]?.h ?? 5;
        if (Math.hypot(q.x - c.x, q.z - c.z) < 2.1 && q.y > c.y - 0.5 && q.y < c.y + h + 0.8) {
          if (mine().on) land_('crystal', 1.1 * weight, w); else { puff('burst', p, 1); say('mission.giant.said.far', 30000); }
          return true;
        }
      }
      if (f) {
        for (const e of EYES) { const b = shellPoint(e.r, e.y, e.a); if (Math.hypot(q.x - b.x, q.y - b.y, q.z - b.z) < 2.6) { land_('eye', weight, w); return true; } }
        // As wide as a blade finds it: a spell stops on its shell, 3.6 m off its bone at a corner.
        if (clawDown(f, into(f, clock())) && Math.min(segment(f.arm, 'claw', p, 12.5), segment(f.arm, 'fore', p, 13)) < 4) { land_('claw', 1.1 * weight, w); return true; }
        for (const [i, b] of BARNACLES.entries()) { const c = footOf(b); if (f.buds[i] && Math.hypot(q.x - c.x, q.y - c.y - 0.7, q.z - c.z) < 1.7) { land_('bud', 1.1 * weight, w, i); return true; } }
      }
      return r < 26.5 && q.y < heightAt(r) - 0.1 && q.y > -4.5 && 'wall';
    },
    flash(on: (p: Xyz, more?: number) => boolean) {
      const f = fight();
      if (!f || !site() || f.crystal > 3) return;
      const w = bodyWorld({ ...crystalFoot(f.crystal), y: crystalFoot(f.crystal).y + 1.5 });
      if (f.crust > 0 && mine().on && on(w, 2)) request('giant.blow', { what: 'crystal', n: 1, crack: true });
      else if (on(bodyWorld(shellPoint(EYES[0]!.r, EYES[0]!.y, 0)), 4)) request('giant.blow', { what: 'eye', n: 1 });
    },
    riseAt(fell: Xyz) {
      const s = site();
      return s && near(fell, 115) && record().seen ? { kind: 'mission', x: s.beach.x, z: s.beach.z, y: s.floor } : null;
    },
    mark(): CompassMark | null { const s = site(), r = record(); return s && r.heard && !r.done && !mapped() ? { x: s.x, z: s.z, key: 'compass.giant', hideWithin: 70 } : null; },

    tick() {
      if (!site()) return;
      kit.hearOfIt();
      if (winAt) { if (onWin && now() > winAt) { winAt = 0; onWin(); } } else if (owes()) onWin?.();
      if (!leadsWorld()) return;
      if (!record().seen && !mapped() && players().some((p) => p.alive && near(p, 95))) ask('seen');
      // The leader is somewhere else, or behind another tab, and a friend fights it: nothing draws it here, and it is directed all the same.
      if (fight() && now() - framedAt > 600) { unseen = phys !== null; step(0.25); }
    },
    reset() {
      placed = spent = false; known = null; skew = 0; begun = -1; beats = []; recent = []; aloneSince = deadSince = 0; ringed = swept = -1; winAt = 0; framedAt = -Infinity;
      spits.length = puffs.length = 0; toldAt = new Map(); pace.clear();
      if (leadsWorld() && fight()) setState({ giantFight: null });
      kit.reset(); ear.reset();
      dug = mapDug();
    },
  };
}
/** Where the chest lies half in the ground of the crown while it sleeps: over the mark a map would show. */
export const CHEST: Xyz = Object.freeze({ x: 3.1, y: shellTop(3.1, 0), z: 0 });
export { CLAW_BLOWS, fromStance };
