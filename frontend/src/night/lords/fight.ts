// fight.ts: a lord at work. Each browser judges its own player's blows on it (rules.ts judge); the one that runs its body (`!e.remote`) does what
// comes of them and steps its natures on the world's clock, and writes how it stands on the body as `mission...` fields, which every friend's
// browser shows. Nothing here ends a night: run.ts does.
import type { Ally, EntityId, Mob } from '../../ecs/entity.ts';
import type { Flat, Point } from '../../types/place.ts';
import { GameMethods, type DamageKind, type DamageSource, type Judged } from '../../GameMethods.ts';
import { mobsQuery } from '../../ecs/world.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { playerBlow } from '../../combat/damage.js';
import { isPlayerSource } from '../../combat/damageSource.ts';
import { playNow } from '../../game/clock.ts';
import { LORD_MOMENT_MS, throughPlate } from '../../game/greatOnes.ts';
import { litLights } from '../../game/lights.ts';
import { castHazard } from '../../game/mobHazards.ts';
import { slideMob } from '../../game/mobSlide.ts';
import { me, players } from '../../net/players.ts';
import { flights, patches, show } from '../../powers/stage.ts';
import { castOf } from '../../powers/elements.ts';
import { burning, charged, iced } from '../../powers/states.ts';
import { HEARTH_BRAZIER, hearthDistance } from '../../world/homeAnchor.ts';
import { HUB_BUILDINGS } from '../../world/hubLayout.ts';
import { groundUnderfoot } from '../../world/underfoot.ts';
import type { VoiceName } from '../../audio/voiceNames.ts';
import { atItsFace, isGreat, isNature, judge, SPLIT, type Deed, type Lord, type Mood, type Nature } from './rules.ts';

const parsed = new Map<string, readonly Nature[]>();
/** The natures of a body, which it carries as one word. */
export function naturesOf(e: Mob | Ally | null | undefined): readonly Nature[] {
  const word = String(e?.missionLord ?? '');
  let list = parsed.get(word);
  if (!list) parsed.set(word, (list = word.split(',').filter(isNature)));
  return list;
}
export const isLord = (e: Mob | null | undefined): boolean => !!e?.missionLord;
export const lordsUp = (): Mob[] => mobsQuery.entities.filter((e) => e.missionLord && e.health > 0 && !e.dyingUntil);
/** Those that came for the night, and not the one at the end of the Lantern Road (missions/lanterns/), whose end is no business of the fire's. */
export const nightLords = (): Mob[] => lordsUp().filter((e) => e.mission !== 'lanterns');
/** The one at the end of the Lantern Road: who it is, since when it stands, and how much there was of it. */
export const aloft: { lord: Lord | null; at: number; full: number } = { lord: null, at: -Infinity, full: 1 };
export const lampsUp = (): Mob[] => mobsQuery.entities.filter((e) => e.missionLamp && e.health > 0 && !e.dyingUntil);

export const OPEN_MS = Object.freeze({ mirrored: 7000, stone: 6000 });
const BRITTLE_MS = 6500;
/** Great blows on its face that bring the stone down. */
const STONE_WEARS = 3;
const FED_MOST = 6;
/** How often a spell comes back, at most, and how a thrown one flies. */
const THROW = Object.freeze({ everyMs: 420, mps: 15, lifeMs: 2600, reach: 0.95, share: 0.75 });
/** Dives: the first, then between two; how long it goes under, how fast, the tell and how far it strikes as it comes up. */
const ANGRY = Object.freeze({ at: 0.5, breathMs: 260 });
const DIG = Object.freeze({ firstMs: 7000, everyMs: 10500, underMs: 2100, mps: 8.5, tellMs: 850, r: 3.6, openMs: 1500, bumpMs: 3600, hurt: 1.35 });
const VEIL = Object.freeze({ lightM: 8, fireM: 4.5, spellM: 5, litMs: 1500 });
/** A thirst: the first, then between two; the longest walk, a mouthful, and how long it is off its drink after a great blow. */
export const THIRST = Object.freeze({ firstMs: 13000, everyMs: 15000, walkMs: 16000, sipMs: 3000, offMs: 11000, atM: 4.6 });
/** Any lord with nobody near it turns to the fire after this long. */
export const ALONE = Object.freeze({ m: 42, ms: 12000 });
const STEAL = Object.freeze({ after: 4, everyMs: 2700, holdMs: 26000 });
/** So long in all a lord may be held still by blows, ice and holes, and then so long by none of them: a hero of twenty powers stood one still for a whole fight, and it
 *  struck once. What its own trick does to it holds it all the same (reel). */
export const HELD = Object.freeze({ mostMs: 1700, freeMs: 3400 });
/** So long after a parry it is still what brings its guard down. */
const TURNED_MS = 1100;
const RISE = Object.freeze({ liesMs: 2500, share: 0.45, lightM: 11 });

/** What the body's own browser remembers of it. */
interface Own {
  at: number; openUntil: number; brittleUntil: number; chill: number; wear: number; fed: number; size: number; damage: number;
  readyFrom: number; angry: boolean; thrownAt: number; digAt: number; digEnd: number; rises: number; riseAt: number; bumped: boolean; free: Flat | null;
  litUntil: number; thirstAt: number; thirstEnd: number; sipAt: number; aloneAt: number;
  hits: Record<string, number>; stoleAt: number; tossAt: number; lamps: number; due: number;
  /** How long it has been held of late, ms; till when nothing holds it; and till when its own trick does. */
  held: number; freeUntil: number; reels: number;
}
/** A spell on its way back to this browser's player. */
export interface Thrown extends Point { type: DamageKind; vx: number; vy: number; vz: number; born: number; from: Point; damage: number; key: string }
export const thrown: Thrown[] = [];

/** What was just done to a lord, for the words under its name: the newest, and when. */
export const said: { deed: string; el: string; at: number } = { deed: '', el: '', at: -Infinity };
export const say = (deed: string, el = '') => { said.deed = deed; said.el = el; said.at = playNow(); };

const own = new Map<EntityId, Own>();
const heard = new Map<string, number>();
export function forgetFight() { own.clear(); thrown.length = 0; heard.clear(); }

const flat = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.z - b.z);
const chest = (e: Mob): Point => ({ x: e.position.x, y: e.position.y + 0.55 * (Number(e.missionSize) || 1), z: e.position.z });
/** A sound at a lord, no more than once in `gap` ms of the wall's clock for each name. */
function sound(name: VoiceName, at: Point, rate = 1, gap = 250, reach = 45) {
  const t = performance.now();
  if (t - (heard.get(name) ?? -Infinity) < gap) return;
  heard.set(name, t);
  useGameStore.getState().playSpatialSound?.(name, [at.x, at.y, at.z], rate, reach);
}
/** Flat stone it cannot come up through: the Hearth's own, and each house's terrace. */
const paved = (x: number, z: number) => hearthDistance(x, z) <= 0 || HUB_BUILDINGS.some((b) => Math.abs(x - b.pos[0] - 0.5) <= 4.5 && Math.abs(z - b.pos[1] - 0.5) <= 4.5);
/** Whether something somebody built lies on the ground there. */
function builtOn(x: number, y: number, z: number) {
  const blocks = useGameStore.getState().worldBlocks;
  if (!blocks?.size) return false;
  const cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z);
  for (let dy = -2; dy <= 1; dy++) if ((blocks.get(`${cx}_${cy + dy}_${cz}`) ?? 0) > 0) return true;
  return false;
}
/** Where it cannot come up: through stone, a hill's as well, or through anything that was built. */
const shut = (x: number, y: number, z: number) => paved(x, z) || builtOn(x, y, z) || groundUnderfoot(x, y, z) === 'stone';

function ownOf(e: Mob, now: number): Own {
  let o = own.get(e.id);
  if (!o) {
    own.set(e.id, (o = {
      at: now, openUntil: 0, brittleUntil: 0, chill: 0, wear: 0, fed: Number(e.missionFed) || 0, size: Number(e.missionSize) || 1, damage: e.damage,
      readyFrom: Math.max(now, e.staggerUntil ?? 0), angry: false, thrownAt: 0, digAt: now + DIG.firstMs, digEnd: 0, rises: 0, riseAt: 0, bumped: false, free: null,
      litUntil: 0, thirstAt: now + THIRST.firstMs, thirstEnd: 0, sipAt: 0, aloneAt: 0, hits: {}, stoleAt: 0, tossAt: 0, lamps: Number(e.missionLamps) || 0, due: 0, held: 0, freeUntil: 0, reels: 0,
    }));
  }
  return o;
}
const reel = (e: Mob, now: number, ms: number) => { e.staggerUntil = Math.max(e.staggerUntil ?? 0, now + ms); e.windupUntil = 0; const o = own.get(e.id); if (o) o.reels = Math.max(o.reels, now + ms); };
/** How far it may be held, and what of it is told to what moves it (game/mobStateSync.ts reads `downUntil`). */
function holds(e: Mob, o: Own, now: number, dt: number) {
  if ((e.staggerUntil ?? 0) > now && now > o.reels && now > o.readyFrom) {
    o.held += dt * 1000;
    if (now >= o.freeUntil && o.held > HELD.mostMs) { o.freeUntil = now + HELD.freeMs; if (iced(e, now)) { sound('freezeShatter', chest(e), 0.9, 0); show('shards', 'frost', chest(e), 620, 3); } }
    if (now < o.freeUntil) { e.staggerUntil = now; if (iced(e, now)) e.frozenUntil = now; o.held = 0; }
  } else o.held = Math.max(0, o.held - dt * 400);
  e.downUntil = e.staggerUntil;
}
const swell = (e: Mob, o: Own) => { e.missionFed = Math.floor(o.fed); e.missionSize = Math.round(o.size * (1 + 0.055 * Math.floor(o.fed)) * 1000) / 1000; e.damage = Math.round(o.damage * (1 + 0.05 * Math.floor(o.fed))); };

/** Send a spell of `type` at this browser's player from `from`. A guard raised in time turns it, as it does an arrow. */
export function throwAt(e: Mob, type: DamageKind, now: number, share: number = THROW.share) {
  const to = me(), from = chest(e), dx = to.x - from.x, dy = to.y - 0.5 - from.y, dz = to.z - from.z, d = Math.hypot(dx, dy, dz) || 1;
  if (thrown.length > 7 || d > 60) return;
  const v = THROW.mps / d;
  thrown.push({ ...from, type, vx: dx * v, vy: dy * v, vz: dz * v, born: now, from: { x: e.position.x, y: e.position.y, z: e.position.z }, damage: Math.max(3, Math.round(e.damage * share)), key: `mob:${e.id}` });
  show('flash', castOf(type), from, 240, 1.4);
}

/** Its mirror cracks, or its stone face comes down. */
function opens(e: Mob, o: Own, now: number) {
  const stone = naturesOf(e).includes('stone');
  e.missionOpen = true;
  o.wear = 0;
  o.openUntil = now + (stone ? OPEN_MS.stone : OPEN_MS.mirrored);
  reel(e, now, stone ? 1500 : 1100);
  const at = chest(e);
  sound(stone ? 'slam' : 'freezeShatter', at, stone ? 0.8 : 1.15, 0);
  show(stone ? 'ring' : 'shards', stone ? 'dust' : 'frost', at, 620, stone ? 4 : 3);
}

function does(e: Mob, o: Own, deed: Deed, type: DamageKind, damage: number, light: number, now: number) {
  const at = chest(e);
  if (deed === 'feeds') {
    e.health = Math.min(e.maxHealth, e.health + Math.min(e.maxHealth * 0.008, damage * 0.25));
    o.fed = Math.min(FED_MOST, o.fed + damage / (light * 7));
    swell(e, o);
  } else if (deed === 'chills') {
    o.chill += 0.34;
    if (o.chill >= 1 && !e.missionBrittle) { o.chill = 0; e.missionBrittle = true; o.brittleUntil = now + BRITTLE_MS; o.fed = 0; swell(e, o); sound('freeze', at, 0.8, 0); }
  } else if (deed === 'shatters') {
    e.missionBrittle = false; o.brittleUntil = 0;
    e.health = Math.max(1, e.health - e.maxHealth * 0.05);
    reel(e, now, 1300);
    sound('freezeShatter', at, 0.75, 0); show('shards', 'frost', at, 700, 4);
  } else if (deed === 'cracks') {
    if (naturesOf(e).includes('stone') && ++o.wear < STONE_WEARS) { reel(e, now, 260); return; }
    opens(e, o, now);
  } else if (deed === 'gives') {
    e.missionStolen = ''; o.hits = {}; o.stoleAt = 0;
    reel(e, now, 1200);
  } else if (deed === 'drives' && e.missionThirst) sober(e, o, now);
}
/** Driven off the fire. */
function sober(e: Mob, o: Own, now: number) {
  e.missionThirst = false; e.missionDrinks = false; e.routed = false; e.isAggro = true;
  o.thirstAt = now + THIRST.offMs; o.aloneAt = 0;
  reel(e, now, 900);
  slideMob(e, e.position.x - HEARTH_BRAZIER.x, e.position.z - HEARTH_BRAZIER.z, 5, now, 0.5);
  e.health = Math.max(1, e.health);
}

/**
 * A blow on a lord, in whatever has struck it: what is left of the damage, 0 for none. A friend's (`told`) has been judged where it was struck, and
 * only does here what else comes of it; what was a great blow there is one here, though little is left of it (`how`).
 */
export function strikes(e: Mob, damage: number, type: DamageKind, source: DamageSource, seeps: boolean, now: number, how: Judged = {}, told = source === 'friend'): number {
  const natures = naturesOf(e), s = useGameStore.getState(), light = Math.max(1, playerBlow(s)), o = e.remote ? null : ownOf(e, now), friend = told;
  if (o && now < o.readyFrom) return 0; // it is still being looked at
  const by = friend ? players().find((p) => p.id === e.hitBy) ?? me() : me();
  const mood: Mood = { open: !!e.missionOpen, lamps: Number(e.missionLamps) || 0, stolen: String(e.missionStolen ?? ''), brittle: !!e.missionBrittle, gone: !!e.missionGone };
  if (!told) how.great = isGreat({ damage, type, light, seeps });
  const great = how.great ?? isGreat({ damage, type, light, seeps }); // a page of before does not say
  const front = (source === 'friend' || isPlayerSource(source)) && natures.includes('stone') && atItsFace(e.position, e.rotation, by.x, by.z);
  const { damage: judged, deeds } = judge(natures, mood, { damage, type, light, front, seeps, great });
  // Nor is it cut down in a breath, however strong the player: its hide is in plates, as a great one's is, and one moment of blows breaks one of them.
  let left = judged;
  if (judged > 0 && !told) {
    const open = mood.open || mood.brittle || (e.staggerUntil ?? 0) > now, part = Math.min(1, e.maxHealth / (Number(e.missionFull) || e.maxHealth)); // a half of one that is Many lasts half as long
    const { through, cracked } = throughPlate(e, judged / e.maxHealth, e.health / e.maxHealth, now, LORD_MOMENT_MS[open ? 'open' : 'whole'] * part);
    if (through * e.maxHealth < judged - 0.01) left = Math.max(1, Math.round(through * e.maxHealth));
    if (cracked) GameMethods.plateCracks?.(e, now);
  }
  const at = chest(e);
  for (const d of deeds) {
    if (source === 'ally' && (d === 'feeds' || d === 'throws')) continue; // a pet that breathes fire does no harm to anyone
    if (!friend) {
      if (d === 'feeds') { say('feeds'); sound('ignite', at, 0.7, 500); if (!seeps) show('burst', 'fire', at, 420, 2.2); }
      else if (d === 'throws' && now - (o?.thrownAt ?? heard.get('throws') ?? -Infinity) > THROW.everyMs) {
        if (o) o.thrownAt = now; else heard.set('throws', now);
        throwAt(e, type, now); say('throws'); sound('mirrorSings', at, 1, 120);
      } else if (d === 'clangs') { sound('clang', at, 0.8, 140); show('flash', 'dust', { x: at.x + Math.sin(e.rotation) * 1.2, y: at.y, z: at.z + Math.cos(e.rotation) * 1.2 }, 160, 0.8); }
      else if (d === 'slides') sound('swing', at, 0.6, 400);
    }
    if (o) does(e, o, d, type, damage, light, now);
    if (d === 'gives' && !friend) { s.restoreMana?.(Math.round(s.maxMana * 0.5)); sound('snatch', at, 1.1, 0); }
  }
  if (!o) return left;
  let take = friend ? damage : left;
  if (!(take > 0)) return 0;
  o.litUntil = now + VEIL.litMs;
  if (o.thirstEnd && great) o.aloneAt = 0;
  if (natures.includes('thieving') && !e.missionStolen && !seeps && source !== 'ally' && type !== 'physical' && (o.hits[type] = (o.hits[type] ?? 0) + 1) >= STEAL.after) {
    e.missionStolen = type; o.stoleAt = now; o.tossAt = now + 1200;
    sound('snatch', at, 0.7, 0);
    show('implode', castOf(type), at, 620, 3);
  }
  if (natures.includes('twice') && !e.missionUp && take >= e.health) {
    if (inTheLight(e) || iced(e, now) || e.missionBrittle || (e.chill ?? 0) > 0.6) { e.missionUp = true; say('stays'); }
    else {
      e.missionUp = true; e.missionGone = 'down'; e.missionSleeps = true;
      o.riseAt = now + RISE.liesMs;
      reel(e, now, RISE.liesMs);
      take = e.health - 1;
      sound('lordRoar', at, 0.6, 0, 70);
      show('ring', 'void', at, 800, 5);
    }
  }
  return take;
}
const inTheLight = (e: Mob) => litLights(useGameStore.getState()).some((l) => l.kind !== 'haven' && flat(l, e.position) < RISE.lightM);

/** Twenty times a second on the browser that runs it. */
function step(e: Mob, o: Own, now: number, dt: number) {
  holds(e, o, now, dt);
  const natures = naturesOf(e), has = (n: Nature) => natures.includes(n);
  let reeling = (e.staggerUntil ?? 0) > now;
  if (e.missionGone === 'down') {
    if (now < o.riseAt) return;
    e.missionGone = ''; e.missionSleeps = false;
    e.health = Math.max(1, Math.round(e.maxHealth * RISE.share));
    e.readyAt = now + 900;
    sound('lordRoar', chest(e), 0.85, 0, 80);
    castHazard({ kind: 'slam', x: e.position.x, y: e.position.y - 0.5, z: e.position.z, r: 5, warnMs: 800, damage: Math.round(e.damage * 1.2), owner: null });
    return;
  }
  // Half of it gone, it hardly draws breath between its blows.
  const angry = e.health < e.maxHealth * ANGRY.at;
  if (angry && !o.angry) { sound('lordRoar', chest(e), 0.9, 0, 80); show('ring', 'fire', e.position, 760, 6); useGameStore.getState().triggerCameraShake?.(0.8); }
  o.angry = angry;
  if (angry && !e.act && (e.readyAt ?? 0) > now + ANGRY.breathMs) e.readyAt = now + ANGRY.breathMs;
  if (e.missionOpen && now > o.openUntil) { e.missionOpen = false; sound('rune', chest(e), 0.7); }
  // Whatever makes it reel brings its guard down with it, and a parry does also while nothing holds it: that is an answer, and not one more blow of a storm.
  if (now > o.readyFrom && !e.missionOpen && (has('mirrored') || has('stone')) && ((e.staggerUntil ?? 0) - now > 600 || now - (e.parriedAt ?? -Infinity) < TURNED_MS)) { opens(e, o, now); reeling = true; }
  if (e.missionBrittle && now > o.brittleUntil) e.missionBrittle = false;
  o.chill = Math.max(0, o.chill - dt * 0.06);
  if (has('tethered')) {
    const n = lampsUp().length;
    if (n < o.lamps) {
      sound('lampOut', chest(e), n ? 1 : 0.8, 0);
      reel(e, now, n ? 700 : 2600);
    }
    if (n !== o.lamps || n !== e.missionLamps) { o.lamps = n; e.missionLamps = n; }
  }
  if (has('digging')) digs(e, o, now, dt, reeling);
  if (e.missionGone) return;
  if (has('veiled')) {
    const { x, z } = e.position;
    const shows = burning(e, now) || charged(e, now) || iced(e, now) || !!e.missionBrittle || (e.windupUntil ?? 0) > now || reeling
      || flights.some((f) => flat(f, e.position) < VEIL.spellM) || patches.some((p) => flat(p, e.position) < VEIL.fireM + (p.r ?? 0))
      || litLights(useGameStore.getState()).some((l) => Math.hypot(l.x - x, l.z - z) < VEIL.lightM);
    if (shows) o.litUntil = Math.max(o.litUntil, now + 350);
    const hidden = now > o.litUntil;
    if (e.missionHidden !== hidden) e.missionHidden = hidden;
  }
  thirsts(e, o, now, has('thirsting'), reeling);
  if (e.missionStolen) {
    if (now - o.stoleAt > STEAL.holdMs) { e.missionStolen = ''; o.hits = {}; }
    else if (now > o.tossAt && !reeling && e.isAggro) { o.tossAt = now + STEAL.everyMs; e.missionTossed = (Number(e.missionTossed) || 0) + 1; }
  }
  if (has('many')) {
    const part = Number(e.missionPart) || 0;
    if (part < SPLIT.at.length && e.health < e.maxHealth * SPLIT.at[part]) splits(e, o, part, now);
  }
}

/** It falls into two: this one goes on as a half, and the leader stands up the other (run.ts), which `missionHalves` asks for. */
function splits(e: Mob, o: Own, part: number, now: number) {
  o.size *= SPLIT.size;
  o.damage = Math.round(o.damage * SPLIT.damage);
  e.missionPart = part + 1;
  e.health = Math.max(1, Math.round(e.health * SPLIT.share));
  e.maxHealth = e.health;
  e.missionHalves = (Number(e.missionHalves) || 0) + 1;
  e.missionStandoff = Math.max(1.8, Number(e.missionStandoff) * 0.8);
  e.missionReach = Number(e.missionStandoff) + 0.4;
  swell(e, o);
  reel(e, now, 900);
  const at = chest(e);
  sound('slam', at, 1.4, 0); show('burst', 'void', at, 520, 3);
}

function digs(e: Mob, o: Own, now: number, dt: number, reeling: boolean) {
  const s = useGameStore.getState(), p = e.position;
  if (!e.missionGone) {
    if (now < o.digAt || reeling || !e.isAggro || (e.windupUntil ?? 0) > now || e.rushing || e.missionThirst) return;
    e.missionGone = 'dug'; e.missionHidden = true; e.missionSleeps = true;
    o.digEnd = now + DIG.underMs; o.rises = 0; o.bumped = false; o.free = shut(p.x, p.y - 0.5, p.z) ? null : { x: p.x, z: p.z };
    sound('underground', p, 1.3, 0); show('ring', 'dust', p, 700, 4);
    return;
  }
  const prey = players().filter((q) => q.alive).sort((a, b) => flat(a, p) - flat(b, p))[0];
  if (!o.rises) {
    if (prey) {
      const dx = prey.x - p.x, dz = prey.z - p.z, d = Math.hypot(dx, dz), go = Math.min(d, DIG.mps * dt);
      if (d > 0.05) { p.x += (dx / d) * go; p.z += (dz / d) * go; e.rotation = Math.atan2(dx, dz); }
      const y = s.getMobFloor?.(p.x, p.z, p.y + 1.5) ?? null;
      if (y !== null && Number.isFinite(y)) p.y = y + 0.5;
      if (!shut(p.x, p.y - 0.5, p.z)) o.free = { x: p.x, z: p.z };
      if (now < o.digEnd - 500 && d > 0.6) return;
    }
    if (now < o.digEnd - 500) return;
    // Under stone it knocks its head, and comes out dizzy where it last had earth over it.
    o.bumped = shut(p.x, p.y - 0.5, p.z);
    if (o.bumped) {
      if (o.free) { p.x = o.free.x; p.z = o.free.z; }
      sound('slam', p, 0.7, 0);
    }
    o.rises = now + DIG.tellMs;
    if (!o.bumped) castHazard({ kind: 'slam', x: p.x, y: p.y - 0.5, z: p.z, r: DIG.r, warnMs: DIG.tellMs, damage: Math.round(e.damage * DIG.hurt), owner: null });
    sound('underground', p, 0.8, 0);
    return;
  }
  if (now < o.rises) return;
  e.missionGone = ''; e.missionHidden = false; e.missionSleeps = false;
  e.missionBumped = o.bumped;
  e.setDownAt = now; e.snapSync = true;
  o.digAt = now + DIG.everyMs;
  e.readyAt = now + DIG.openMs;
  if (o.bumped) reel(e, now, DIG.bumpMs);
  else { e.toss = { at: now, h: 1.6, ms: 520 }; e.staggerUntil = now + 520; }
  show('ring', 'dust', p, 700, DIG.r + 1.5);
  show('burst', 'dust', { x: p.x, y: p.y + 0.6, z: p.z }, 520, 3);
}

function thirsts(e: Mob, o: Own, now: number, thirsty: boolean, reeling: boolean) {
  const s = useGameStore.getState(), lit = s.hearthLit !== false && (s.hearthFlame ?? 1) > 0;
  const near = players().some((p) => p.alive && flat(p, e.position) < ALONE.m);
  if (near) o.aloneAt = 0; else if (!o.aloneAt) o.aloneAt = now;
  const alone = !!o.aloneAt && now - o.aloneAt > ALONE.ms;
  if (!e.missionThirst) {
    if (!lit || reeling || (e.windupUntil ?? 0) > now || e.rushing || !(alone || (thirsty && now > o.thirstAt))) return;
    e.missionThirst = true; o.thirstEnd = now + THIRST.walkMs; o.sipAt = 0;
    e.isAggro = false; e.act = ''; e.actPhase = '';
    sound('lordRoar', chest(e), 1.2, 0, 60);
  }
  // It turns its back on everyone and walks to the fire.
  e.routed = true;
  e.isAggro = false;
  e.marchX = HEARTH_BRAZIER.x; e.marchZ = HEARTH_BRAZIER.z;
  const at = flat(e.position, HEARTH_BRAZIER) < THIRST.atM;
  if (at) {
    if (!o.sipAt) o.sipAt = now + THIRST.sipMs * 0.6;
    if (!e.missionDrinks) e.missionDrinks = true;
    e.marchX = e.position.x; e.marchZ = e.position.z;
    e.rotation = Math.atan2(HEARTH_BRAZIER.x - e.position.x, HEARTH_BRAZIER.z - e.position.z);
    if (now > o.sipAt && !reeling) {
      o.sipAt = now + THIRST.sipMs;
      e.missionSips = (Number(e.missionSips) || 0) + 1;
      o.fed = Math.min(FED_MOST, o.fed + 1);
      e.health = Math.min(e.maxHealth, e.health + e.maxHealth * 0.03);
      swell(e, o);
      sound('gulp', chest(e), 1, 0);
    }
  } else if (now > o.thirstEnd && !alone) {
    // Walls, or legs too short: it gives up for now.
    e.missionThirst = false; e.missionDrinks = false; e.routed = false; e.isAggro = true;
    o.thirstAt = now + THIRST.everyMs;
  }
  if (!lit || (near && !thirsty)) { e.missionThirst = false; e.missionDrinks = false; e.routed = false; e.isAggro = true; o.thirstAt = now + THIRST.everyMs; }
}

let last = 0;
const tossed = new Map<EntityId, number>();
/** Every lord here one step on, `now` of the world's clock; and what is on its way back to this player. */
export function stepFight(now: number) {
  const dt = Math.min(0.15, Math.max(0, (now - last) / 1000));
  last = now;
  if (dt <= 0) return;
  const up = lordsUp();
  for (const e of up) {
    if (!e.remote) step(e, ownOf(e, now), now, dt);
    // A stolen spell is thrown at each player by their own browser.
    const n = Number(e.missionTossed) || 0;
    if (e.missionStolen && n > (tossed.get(e.id) ?? n - 1)) throwAt(e, e.missionStolen as DamageKind, now, 0.95);
    tossed.set(e.id, n);
  }
  if (!up.length) { if (own.size) own.clear(); if (tossed.size) tossed.clear(); }
  if (!thrown.length) return;
  const p = me(), s = useGameStore.getState();
  for (let i = thrown.length - 1; i >= 0; i--) {
    const b = thrown[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    const met = Math.hypot(b.x - p.x, b.z - p.z) < THROW.reach && b.y < p.y + 0.4 && b.y > p.y - 1.7;
    if (met) s.damagePlayer?.(b.damage, 'projectile', b.from, b.key);
    if (met || now - b.born > THROW.lifeMs) { show('burst', castOf(b.type), b, 360, 1.3); thrown.splice(i, 1); }
  }
}
