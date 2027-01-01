// run.ts — the Lost Pup in the running game: the storm and its gusts, the trail as it is walked, the pack round the pup, the
// pup coming to a held-out hand, and its mother, who carries the player home. The story's record is the store's
// `missions.pup` (missions/pup/rules.ts moves it). The mother's body and the storm are each browser's own picture of it.
import { CALLS, FRESH, LAST, LEGS, objective, sanitize, step } from './rules.ts';
import { GameMethods } from '../../GameMethods.ts';
import { makeEar } from '../calls.ts';
import { missionKit } from '../kit.ts';
import type { CompassMark, MissionDeps, MissionKit } from '../types.ts';
import { film, type Cut } from '../shot.ts';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';
import type { PupStory } from './rules.ts';
import { stonesOf, type Spot } from './trail.ts';
import type { PupSite } from './where.ts';
import type { GameState } from '../../store/gameState.ts';
import { blockingSurfaceUp } from '../../input/inputLive.ts';
import { leadsWorld } from '../../net/role.js';
import { SPRINGS } from '../../world/worldSeed.ts';
import { me, players } from '../../net/players.js';
import { groundForMover } from '../../game/mobFloor.js';
import { getClimateSeed } from '../../world/climate.ts';
import type { VoiceName } from '../../audio/voiceNames.ts';
import { newPup } from '../../pets/pup.ts';
import { pet, playerFeet, resetPet, type PetGame } from '../../pets/petBrain.ts';
import { dismount, mount, riding } from '../../pets/ride.ts';
import { wrapAngle } from '../../utils/maths.ts';

/** What the story reads of the store past what the pup does. */
type PupGame = PetGame & Partial<Pick<GameState, 'gameStarted' | 'shrineHold' | 'playerRigidBodyRef' | 'setWeatherMoodBoost' | 'exitBeastForm'>>;
interface Place extends Spot { y: number }
/** A body the story moves: its mother, or the pup before it is anyone's. */
interface Body { x: number; y: number; z: number; yaw: number; mps: number }
interface Mother extends Body { placed: boolean; leaving: number; howlUntil: number }

export const REWARD = Object.freeze({ pet: { xp: 200 }, home: { xp: 400, coins: 200 } });
/** The wind: a gust every `everyMs`, `forMs` long, that pushes at `mps`. A stone keeps it off for `lee` metres behind it. */
const GUST = Object.freeze({ everyMs: 6500, forMs: 3000, mps: 13, lee: 4.5 });
const STORM_IN = 48, STORM_OUT = 80; // metres off the trail the storm is full at, and gone by
const HOME_M = 24;
/** Whoever is this far over the land goes over the trail and not along it, metres: on the Isleback, which swims round the land at a hundred and more. */
const OVER_M = 25;
const BACK_M = 22; // how far back down the way home a fall rises
const CRY_MS = 4200, CALL_REST_MS = 900;
const PACK = 3;
const isHome = (p: Spot) => Math.hypot(p.x, p.z) < HOME_M;
const MOTHER_MPS = 14;
/** How long a friend who is gone is waited for, ms: a phone that loads the page anew has them back within it. */
const GONE_MS = 90_000;
/** The world (its seed) this browser's player has a part of the way home in, as somebody's friend: it outlives the page, until the story has ended and paid them. */
const PART_KEY = 'crafty_pup_home';
/** By the land alone, for a seed gains a word when a later game raises something in its seas (world/worldSeed.ts). */
const part = () => (getClimateSeed() ?? 0) % SPRINGS;
const hasPart = () => { try { return Number(localStorage.getItem(PART_KEY) ?? NaN) % SPRINGS === part(); } catch { return false; } };
const keepPart = (on: boolean) => { try { if (on) localStorage.setItem(PART_KEY, String(part())); else localStorage.removeItem(PART_KEY); } catch { /* storage blocked: this page only */ } };
const PUP_MS = 4000; // how long the pup is looked at, once it has come to the hand

/** The way the wind blows over a leg: against whoever walks it, a little across. */
export const windOver = (a: Spot, b: Spot) => { const d = Math.hypot(b.x - a.x, b.z - a.z) || 1, x = (a.x - b.x) / d, z = (a.z - b.z) / d; return { x: x * 0.94 - z * 0.34, z: z * 0.94 + x * 0.34 }; };

export type PupRun = ReturnType<typeof makePup>;

export function makePup(deps: MissionDeps<PupGame>) {
  const { getState, setState, now } = deps;
  const id = 'pup';
  const kit: MissionKit<PupStory, PupSite> = missionKit(id, {
    sanitize, step, fresh: FRESH, leads: ['heard', 'way', 'found', 'pack'],
    // The trail runs further than one circle round its middle, and the way home ends at the Hearth.
    reaches: (p, event) => (event === 'home' ? Math.hypot(p.x, p.z) < HOME_M + 10 : toTrail(p) < 90),
  }, deps, changedTo);
  const { record, ask, site } = kit;
  const mother: Mother = { placed: false, x: 0, y: 0, z: 0, yaw: 0, mps: 0, leaving: 0, howlUntil: 0 };
  const cub = { x: 0, y: 0, z: 0, yaw: 0, mps: 0, happyUntil: 0 };
  // Whether this browser's player has a part in the way home: they were on the trail when the pup came, or since.
  let homeward = false;
  const peace = makeEar(now, deps.mobs, () => [me()]);
  let part = false; // the same, as a guest: kept past the page (PART_KEY)
  let metAt = -Infinity, outAt = 0; // when somebody else was last in the world, and when one of all here was last away from the Hearth
  let guarded = false, cryAt = 0, calledAt = 0, nameAt = 0, howlAt = 0, storm = 0, moody = false;
  let cry = { at: -Infinity, x: 0, z: 0 };

  const den = () => site()!;
  const point = (n: number) => site()!.points[n];
  const nook = () => point(LAST);
  /** Before the den, on its open side: the boulders stand round the rest of it. */
  const mouth = () => { const s = site()!, w = point(1), d = Math.hypot(w.x - s.x, w.z - s.z) || 1; return { x: s.x + ((w.x - s.x) / d) * 10, z: s.z + ((w.z - s.z) / d) * 10 }; };
  const floorAt = (x: number, z: number, feet: number): number => groundForMover(getState().getMobFloor, getState().getMobGroundLevel, x, z, feet, true) ?? NaN;
  const toTrail = (p: Spot) => {
    let best = Infinity;
    const pts = site()!.points;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dz = b.z - a.z;
      const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(p.x - a.x - dx * k, p.z - a.z - dz * k));
    }
    return best;
  };
  const afoot = (p: Place) => p.y < site()!.ground(p.x, p.z) + OVER_M;
  const by = (p: Spot, q: Spot, m: number) => Math.hypot(p.x - q.x, p.z - q.z) < m;

  function changedTo(before: PupStory, after: PupStory) {
    const won = (f: keyof PupStory) => after[f] && !before[f];
    if (won('heard') && !after.seen) kit.announce();
    // Whoever comes on the pup first, from the trail's far end, is shown that, and not a hound two hundred metres off.
    if (won('seen') && !won('found')) { kit.card('mission.pup.card.seen'); if (kit.here()) { mother.howlUntil = now() + 1900; sound('stormHowl', mother, 0.62, 160); later(150, seeMother); } }
    if (after.way > before.way && LEGS[after.way + 1] !== LEGS[after.way] && !after.found) kit.say(`mission.pup.said.${LEGS[after.way + 1] as 'fork' | 'wind' | 'cry'}`); // plain ground is only where it starts
    if (won('found')) { kit.card('mission.pup.card.found'); later(650, seeCub); }
    if (won('pack')) kit.say('mission.pup.said.pack');
    if (after.calm > before.calm) { cub.happyUntil = now() + 900; sound('pupYip', cub, 1.35 - after.calm * 0.1); }
    if (won('pet')) {
      kit.pay(REWARD.pet);
      sound('stormHowl', nook(), 0.7, 120);
      kit.card('mission.pup.card.pet');
      later(350, seePup);
      later(350 + PUP_MS, seeRide);
      mother.placed = false;
    }
    if (won('done')) {
      if (part && kit.here()) keepPart(part = false);
      kit.pay(REWARD.home);
      kit.card('mission.pup.card.done');
      if (riding() === 'mother' && isHome(me())) dismount(); // a friend behind the first one home rides on in
      if (kit.here()) mother.leaving = now() + 14000;
      later(500, seeLeave);
    }
  }

  // The story's moments, filmed for whoever is there (missions/shot.ts). Each is worked out when it starts: by then the
  // bodies it looks at stand where they will.
  let coming: { at: number; cuts: () => Cut[] | null }[] = [];
  const later = (ms: number, cuts: () => Cut[] | null) => { if (kit.here()) coming.push({ at: now() + ms, cuts }); };
  const play = () => {
    const next = coming.find((c) => now() >= c.at);
    if (!next) return;
    coming = coming.filter((c) => c !== next);
    const cuts = next.cuts();
    if (cuts && kit.here()) film(cuts);
  };
  /** `out` metres from `of` toward `to`, `aside` to its right, `h` over the ground there or over `of`, whichever is higher. */
  const from = (of: Place, to: Spot, out: number, aside: number, h: number) => {
    const d = Math.hypot(to.x - of.x, to.z - of.z) || 1, ux = (to.x - of.x) / d, uz = (to.z - of.z) / d;
    const x = of.x + ux * out - uz * aside, z = of.z + uz * out + ux * aside;
    return { x, y: Math.max(of.y, site()!.ground(x, z)) + h, z };
  };
  const over = (p: Place, h: number) => ({ x: p.x, y: p.y + h, z: p.z });
  const seeMother = (): Cut[] => {
    const m = { ...mother }, w = mouth();
    return [{ from: from(m, w, 7.6, 2.4, 0.4), to: from(m, w, 5.6, 1.2, 0.8), look: over(m, 1.7), lookTo: over(m, 2.5), ms: 3600, title: 'mission.pup.card.seen' }];
  };
  const seeCub = (): Cut[] => {
    const c = { ...cub }, w = point(LAST - 1);
    return [{ from: from(c, w, 10.5, -5, 4.2), to: from(c, w, 8, -3.4, 2.9), look: over(c, 0.7), ms: 2800, title: 'mission.pup.card.found' }];
  };
  const seePup = (): Cut[] => {
    const c = { x: pet.x, y: pet.y, z: pet.z }, w = point(LAST - 1);
    getState().triggerGPUSparks?.({ x: c.x, y: c.y + 0.7, z: c.z }, '#FF9BC2', 40, 'arcane');
    return [{ from: from(c, w, 2.4, 1.2, 0.65), to: from(c, w, 1.2, 0.25, 0.45), look: over(c, 0.4), lookTo: over(c, 0.48), ms: PUP_MS - 300, title: 'mission.pup.card.pet' }];
  };
  const seeRide = (): Cut[] | null => {
    if (!mother.placed) return null;
    const m = { ...mother }, p = playerFeet();
    return [{ from: from(m, p, 9, 2.5, 0.8), to: from(m, p, 7.5, 1.6, 1.3), look: over(m, 1.4), lookTo: over(m, 2.6), ms: 2600 }];
  };
  const seeLeave = (): Cut[] | null => {
    if (!mother.placed) return null;
    const m = { ...mother }, p = playerFeet();
    mother.howlUntil = now() + 2400;
    sound('stormHowl', m, 0.7, 200);
    // From the side, low, with the pup in it: the two of them say goodbye.
    const c = pet.placed && by(pet, m, 9) ? pet : from(m, p, 3, 0, 0), mid = { x: (m.x + c.x) / 2, y: Math.min(m.y, c.y), z: (m.z + c.z) / 2 };
    const out = 4.6 + Math.hypot(c.x - m.x, c.z - m.z) * 0.5, side = { x: mid.x - (m.z - c.z), z: mid.z + (m.x - c.x) };
    return [{ from: from(mid, side, out, 0.8, 0.5), to: from(mid, side, out - 0.9, 0, 0.7), look: over(mid, 1.2), lookTo: over(mid, 1.6), ms: 3800, title: 'mission.pup.card.done' }];
  };
  const sound = (name: VoiceName, p: Spot & { y?: number }, rate = 1, reach = 30) => getState().playSpatialSound?.(name, [p.x, (p.y ?? me().y - 1) + 1, p.z], rate, reach);

  /** How hard it storms where this browser's player is, 0 to 1. */
  const stormAt = (p: Spot) => {
    const r = record();
    if (r.done || !site()) return 0;
    const near = Math.max(0, Math.min(1, (STORM_OUT - toTrail(p)) / (STORM_OUT - STORM_IN)));
    // It follows them some of the way home, and lets go as the Hearth comes near.
    return r.pet ? Math.max(near, Math.min(0.75, Math.max(0, (Math.hypot(p.x, p.z) - 40) / 160)) * (kit.here() ? 1 : 0)) : near;
  };
  const gustNow = () => { const k = (now() % GUST.everyMs) / GUST.forMs; return k < 1 ? Math.sin(Math.PI * k) : 0; };
  /** The leg being walked, if the wind is on it. */
  const windyLeg = () => { const n = record().way + 1; return !record().found && LEGS[n] === 'wind' ? n : 0; };

  const stepGust = (p: Place & { alive: boolean }, dt: number) => {
    const n = windyLeg(), g = n ? gustNow() : 0;
    if (!g || !(dt > 0) || riding() || !p.alive || !afoot(p) || getState().shrineHold) return; // it would blow them out of a shrine's ring
    const a = point(n - 1), b = point(n), w = windOver(a, b);
    if (!by(p, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, 26)) return;
    // In a stone's lee: close behind it, down the wind from it.
    for (const s of stonesOf(a, b)) {
      const dx = p.x - s.x, dz = p.z - s.z, along = dx * w.x + dz * w.z;
      if (along > -0.6 && along < GUST.lee && Math.abs(dx * -w.z + dz * w.x) < 1.5) return;
    }
    const k = GUST.mps * 8 * g * dt; // the shove runs down at 8 a second (player/stride.ts), so this holds it at mps
    getState().playerRigidBodyRef?.current?.applyImpulse?.({ x: w.x * k, y: 0, z: w.z * k });
  };

  const settle = (m: Mother, x: number, z: number, feet: number) => { const y = floorAt(x, z, feet); m.x = x; m.z = z; m.y = Number.isFinite(y) ? y : site()!.ground(x, z); m.placed = true; };
  const face = (m: Body, q: Spot, k: number) => { const turn = Math.atan2(q.x - m.x, q.z - m.z) - m.yaw; m.yaw += wrapAngle(turn) * Math.min(1, k); };

  const stepMother = (p: Place, dt: number) => {
    const r = record();
    if (riding() === 'mother') { mother.placed = false; mother.x = p.x; mother.y = p.y; mother.z = p.z; return; }
    const follows = r.pet && !r.done;
    const post = r.done && !mother.leaving ? den() : follows || r.done ? null : den();
    if (post) {
      if (!mother.placed || !by(mother, post, 1.5)) { settle(mother, post.x, post.z, site()!.ground(post.x, post.z) + 0.5); mother.yaw = Math.atan2(p.x - post.x, p.z - post.z); }
      mother.mps = 0;
      if (by(mother, p, 26)) face(mother, p, dt * 2);
      if (!r.seen && now() > howlAt && by(mother, p, 120)) { howlAt = now() + 9000; mother.howlUntil = now() + 900; sound('stormHowl', mother, 0.62, 160); }
      return;
    }
    // Hers to follow the player home, and then to run back to her den.
    const to = follows ? p : den();
    if (!mother.placed || (follows && !by(mother, p, 45))) {
      const a = Math.atan2(to.x - p.x, to.z - p.z) || 0;
      settle(mother, p.x + Math.sin(a + 2) * 7, p.z + Math.cos(a + 2) * 7, p.y);
    }
    if (r.done && now() > mother.leaving + 9000) { mother.leaving = 0; mother.placed = false; return; }
    const waits = r.done && now() < mother.leaving;
    const d = Math.hypot(to.x - mother.x, to.z - mother.z), stop = follows ? 5.5 : 1;
    let went = 0;
    if (!waits && d > stop) {
      const s = Math.min(MOTHER_MPS * dt, d - stop);
      const x = mother.x + ((to.x - mother.x) / d) * s, z = mother.z + ((to.z - mother.z) / d) * s, y = floorAt(x, z, mother.y);
      if (Number.isFinite(y)) { mother.x = x; mother.z = z; mother.y += (y - mother.y) * Math.min(1, dt * 12); went = s; }
    }
    face(mother, waits ? p : to, dt * 5);
    mother.mps += ((dt > 0 ? went / dt : 0) - mother.mps) * Math.min(1, dt * 10);
  };

  const stepCub = (p: Place, dt: number) => {
    const r = record(), n = nook();
    if (!r.found && !by(p, n, 60)) return;
    // Each call brings it a third of the way to the hand.
    const d = Math.hypot(p.x - n.x, p.z - n.z) || 1, k = by(p, n, 14) ? (Math.min(d, 5) - 1.4) * (r.calm / CALLS) : 0;
    const x = n.x + ((p.x - n.x) / d) * k, z = n.z + ((p.z - n.z) / d) * k;
    const step_ = Math.min(1, dt * 3), was = cub.x, wz = cub.z;
    if (!by(cub, n, 20)) { cub.x = n.x; cub.z = n.z; }
    cub.x += (x - cub.x) * step_; cub.z += (z - cub.z) * step_;
    const y = floorAt(cub.x, cub.z, site()!.ground(cub.x, cub.z) + 0.5);
    cub.y = Number.isFinite(y) ? y : site()!.ground(cub.x, cub.z);
    cub.mps = dt > 0 ? Math.hypot(cub.x - was, cub.z - wz) / dt : 0;
    face(cub, p, dt * 4);
  };

  const clearSky = () => { coming = []; moody = false; storm = 0; getState().setWeatherMoodBoost?.(0, 'mission'); };

  /** The mother near enough to climb on, once she is offering. */
  const canClimb = (p: Place) => record().pet && !record().done && mother.placed && by(mother, p, 5.5) && Math.abs(mother.y - p.y) < 4;

  return {
    id, site, record, ask, changed: kit.changed, mother, cub,
    cry: () => cry,
    storm: () => storm,
    gust: gustNow,
    windyLeg,
    wake: 118,
    middle: () => { const s = site(); return s && { x: s.points.reduce((a, q) => a + q.x, 0) / s.points.length, z: s.points.reduce((a, q) => a + q.z, 0) / s.points.length }; },
    /** The way home is the mission's ground wherever it goes, and so is where the mother takes her leave. */
    holds: () => homeward && record().pet && (!record().done || mother.leaving > 0),
    goal() {
      const p = site() ? playerFeet() : null;
      if (p && riding() !== 'mother' && canClimb(p)) return 'mission.pup.go.climb';
      return objective(record());
    },
    use() {
      if (!site()) return false;
      const r = record(), p = playerFeet();
      if (canClimb(p) && !riding()) {
        // Fresh from the fight for the pup, the player may still be a beast, a giant or a dragon: it is a person who climbs up.
        getState().exitBeastForm?.();
        GameMethods.powers?.rest();
        const e = getState().gameCamera?.matrixWorld.elements;
        mount('mother', e ? Math.atan2(e[8], e[10]) : 0);
        getState().addNotification?.('pup.ride.down', 'info');
        sound('stormHowl', p, 0.8, 60);
        return true;
      }
      if (!r.seen && by(p, den(), 8) && afoot(p)) return ask('seen');
      if (r.pack && !r.pet && by(p, cub, 4.5)) {
        if (now() - calledAt < CALL_REST_MS) return true;
        calledAt = now();
        return ask('calm');
      }
      return false;
    },
    offer() {
      if (!site()) return null;
      const r = record(), p = playerFeet();
      if (canClimb(p) && !riding()) return 'act.climb';
      return r.pack && !r.pet && by(p, cub, 4.5) ? 'act.hand' : null;
    },
    riseAt(fell: Spot) {
      const r = record();
      if (!site() || !r.seen || r.done || toTrail(fell) > 60) return null;
      const w = point(Math.min(r.way, LAST - 1));
      return { kind: 'mission', x: w.x, z: w.z, y: site()!.ground(w.x, w.z) };
    },
    /** A fall on the way home rises a little way back, on dry land: the nearest light is often the Hearth, and to rise there would bring the pup home. */
    riseLate(fell: Spot) {
      const r = record();
      if (!site() || !homeward || !r.pet || r.done) return null;
      const n = nook(), d = Math.hypot(n.x - fell.x, n.z - fell.z) || 1;
      for (let m = BACK_M; m < d; m += 6) {
        const x = fell.x + ((n.x - fell.x) / d) * m, z = fell.z + ((n.z - fell.z) / d) * m, y = site()!.ground(x, z);
        if (y > SEA_LEVEL + 1 && Math.hypot(x, z) > HOME_M + BACK_M) return { kind: 'mission', x, y, z };
      }
      return { kind: 'mission', x: n.x, y: site()!.ground(n.x, n.z), z: n.z };
    },
    mark(): CompassMark | null {
      const s = site(), r = record();
      if (!s || r.done) return null;
      if (r.pet) return { x: 0, z: 0, key: 'compass.pupHome', hideWithin: HOME_M };
      if (!r.seen) { const w = mouth(); return { x: w.x, z: w.z, key: 'compass.pup', hideWithin: 3 }; }
      // On the trail the eyes are for the prints; off it, the way back is to where they were lost.
      const w = point(r.way), p = me();
      return toTrail(p) > 40 ? { x: w.x, z: w.z, key: 'compass.pupTrail', hideWithin: 8 } : null;
    },

    tick() {
      if (!site()) return;
      const s = getState(), r = record(), t = now();
      // With friends in the world this ticks behind an open page too: the question waits till it closes, or the page's close would take both. And it
      // stops nothing: one whose friend won the pup without them may be in a fight.
      if (nameAt && peace.ready(true, 0) && t > nameAt && !blockingSurfaceUp(s)) { nameAt = 0; if (s.pup && !s.pup.name) s.setShowPupName?.(true); }
      // Each player in this world has the pup they saved, whenever they came: there on the trail, or later.
      if (r.pet && !s.pup) {
        setState({ pup: newPup() });
        resetPet();
        // It is the same small body that came to the hand, and glad of it.
        if (cub.x && by(cub, playerFeet(), 20)) {
          const n = nook(), w = point(LAST - 1), d = Math.hypot(w.x - n.x, w.z - n.z) || 1, x = n.x + ((w.x - n.x) / d) * 1.7, z = n.z + ((w.z - n.z) / d) * 1.7;
          Object.assign(pet, { placed: true, x, y: s.getMobFloor ? floorAt(x, z, cub.y + 0.5) || cub.y : cub.y, z, yaw: Math.atan2(w.x - n.x, w.z - n.z), mps: 0, freeAt: t, happyUntil: t + PUP_MS });
        }
        nameAt = t + 700 + PUP_MS + 2600;
      }
      const mine = me();
      const all = players(), plays = mine.alive && s.gameStarted !== false, visits = !leadsWorld();
      if (all.length > 1) metAt = t;
      if (visits || !r.pet || !all.every((p) => !p.alive || isHome(p))) outAt = t;
      if (!r.pet) homeward = false;
      else if (!r.done) {
        // A lone player is on the way home wherever they loaded, but not one whose friend's page is only being opened again; one of several
        // once they have been on the trail. If whoever that was has gone, the pup is home when everybody still here has been there for a while.
        if (toTrail(mine) < 90) { homeward = true; if (visits && !part) keepPart(part = true); }
        else if ((visits && part) || t - (all.length < 2 ? metAt : outAt) > GONE_MS) homeward = true;
        if (homeward && plays && isHome(mine)) { setState({ missionHere: id }); ask('home'); return; }
      }
      // It ended while they were out of the world.
      if (r.done && part && plays && visits) { keepPart(part = false); setState({ missionHere: id }); kit.pay(REWARD.home); kit.card('mission.pup.card.done'); }
      kit.hearOfIt();
      if (!leadsWorld() || r.done) return;
      const near = all.filter((p) => p.alive && toTrail(p) < 90);
      if (r.pet) return;
      const close = (q: Spot, m: number) => near.some((p) => by(p, q, m) && afoot(p));
      if (!near.length) { if (guarded) kit.sweep(() => true); guarded = false; return; }
      if (!r.seen && (close(den(), 7) || close(mouth(), 5))) ask('seen');
      if (r.seen && !r.found) for (let n = LAST - 1; n > r.way; n--) if (close(point(n), 9)) { ask('way', n); break; }
      if (!r.found && close(nook(), 17)) ask('found');
      if (r.found && !r.pack) {
        if (guarded && !kit.mine().length) { guarded = false; ask('pack'); }
        else if (!guarded && close(nook(), 34)) {
          const n = nook();
          for (let i = 0; i < PACK; i++) {
            const a = (i / PACK) * Math.PI * 2 + 0.6;
            const at = { x: n.x + Math.cos(a) * 5, z: n.z + Math.sin(a) * 5 };
            kit.place('duskhound', kit.local(at.x, site()!.ground(at.x, at.z), at.z), {});
          }
          guarded = kit.mine().length > 0;
        }
      }
    },

    /** Each drawn frame, `dt` world seconds on: what this browser's own player meets. */
    frame(dt: number) {
      if (!site()) return;
      play();
      const p = playerFeet(), r = record(), t = now();
      storm += (stormAt(p) - storm) * Math.min(1, dt * 1.2);
      // The sky darkens and the lightning comes with it (render/LightningDriver.ts reads the same boost).
      const dark = storm > 0.35;
      if (dark !== moody) { moody = dark; getState().setWeatherMoodBoost?.(dark ? 0.8 : 0, 'mission'); }
      stepGust(p, dt);
      stepMother(p, dt);
      if (!r.pet) stepCub(p, dt);
      const n = r.way + 1;
      if (r.seen && !r.found && LEGS[n] === 'cry' && t > cryAt && by(p, point(n), 60)) {
        cryAt = t + CRY_MS;
        cry = { at: t, x: point(n).x, z: point(n).z };
        sound('whimper', { ...point(n), y: site()!.ground(point(n).x, point(n).z) }, 1, 60);
      }
    },
    away: clearSky,
    reset() {
      clearSky(); homeward = false; part = hasPart(); metAt = -Infinity; outAt = now(); guarded = false; cryAt = 0; calledAt = 0; nameAt = 0; peace.reset(); howlAt = 0; coming = []; mother.placed = false; mother.leaving = 0;
      cub.x = cub.z = 0; cub.happyUntil = 0; cry = { at: -Infinity, x: 0, z: 0 };
      kit.reset();
    },
  };
}
