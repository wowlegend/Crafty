// volley.ts: the stone king. His broken face hangs in the air at the far side of the island and spits a burning star at a player, which finds them wherever they run.
// A blow that meets it sends it back. The first time that cracks him; then he blows it back once himself, and then twice, each time faster; and at the third crack he comes down.
// Whoever is late is burnt a little and told so, and he begins that round again, a blow shorter after every second miss. A star on its way back to him burns what it flies through.
import { castHazard } from '../../game/mobHazards.ts';
import { GameMethods } from '../../GameMethods.ts';
import { show } from '../../arms/armsWorld.ts';
import { showWord } from '../../fight/numbers.ts';
import { playerFight } from '../../fight/playerFight.ts';
import { show as cast } from '../../powers/stage.ts';
import { addShake } from '../../game/cameraShakeChannel.ts';
import type { Point } from '../../types/place.ts';
import { RAIDERS } from './rules.ts';
import { edgeOf } from './shape.ts';
import type { Going, IsleWorld, Local, StoneKing } from './trials.ts';

/** `rounds`: how often it is struck back before it cracks him. How fast it flies, and how much faster after each blow; how near a blade meets it, and so long before it is there a swing still does; how long he draws breath, and
 *  rests after a crack; what a star that lands costs, a share of all the health there is. */
export const VOLLEY = Object.freeze({ rounds: [1, 2, 3] as const, mps: 9.5, faster: 1.14, near: 4.3, earlyMs: 280, drawsMs: 1000, restsMs: 1500, hurts: 0.1, r: 1.9, /** A hand that came too soon is out of it for so long. */ outMs: 480, /** So long a star hangs before a blade that is on its way to it. */ hangsMs: 320, /** What a miss is told from: whoever swung no longer ago than this was too soon. */ soonMs: 1000 });
/** So far under their eyes it flies at them. */
const CHEST_M = 0.5;
const BLOWS = VOLLEY.rounds.reduce((a, b) => a + b, 0);
/** What he does. 0 rests, 1 draws breath, 2 the star comes, 3 it flies back to him, 4 he is broken. */
const RESTS = 0, DRAWS = 1, COMES = 2, GOES = 3, FALLS = 4;

/** His face, over the far side of the island: it sways there, and so his stars come from this side and from that. */
export const kingAt = (ms: number): Local => ({ x: Math.sin(ms / 2300) * 5.4, z: -9.8, h: 5 + 0.35 * Math.sin(ms / 1500) });
/** His mouth, on the side of whom he looks at. */
const mouthAt = (ms: number, to?: { x: number; z: number }): Local => { const k = kingAt(ms), dx = (to?.x ?? 0) - k.x, dz = (to?.z ?? 14) - k.z, d = Math.hypot(dx, dz) || 1; return { x: k.x + (dx / d) * 1.7, h: k.h - 1.7, z: k.z + (dz / d) * 1.7 }; };
interface Leg { /** Counts up with every turn of the star. */ n: number; does: number; /** Whom it flies at. */ who: number; from: Local; at: number; ms: number; heat: number }
/** Where the star is on its way to `to`: it bends out to one side and then the other, and over. */
export function starAt(leg: Pick<Leg, 'n' | 'from' | 'at' | 'ms'>, now: number, to: Local): Local {
  const k = Math.max(0, Math.min(1, (now - leg.at) / leg.ms)), dx = to.x - leg.from.x, dz = to.z - leg.from.z, d = Math.hypot(dx, dz) || 1, side = Math.sin(Math.PI * k) * [0, 2.6, -2.8, 3.4, -1.6, 3, -3.4][leg.n % 7]!;
  return { x: leg.from.x + dx * k + (dz / d) * side, h: leg.from.h + (to.h - leg.from.h) * k + Math.sin(Math.PI * k) * 1.1, z: leg.from.z + dz * k - (dx / d) * side };
}
/** A swing from `at` along `dir` meets it. */
const meets = (star: Local, at: Local, dir?: Local, near: number = VOLLEY.near) => { const dx = star.x - at.x, dz = star.z - at.z, d = Math.hypot(dx, dz); return d < near && Math.abs(star.h - at.h) < 5 && (!dir || d < 1.4 || (dx * dir.x + dz * dir.z) / (d * (Math.hypot(dir.x, dir.z) || 1)) > 0.2); };

/** The hero is in the middle of a blow whose edge is not there yet: a heavy sword takes a third of a second to come round, and a star that did not wait for it could not be struck with one. */
const onItsWay = () => { const { move, ms } = playerFight.me; return !!move?.live?.[0] && ms < move.live[0][0] + 50; };
/** He cracks: whoever is there feels it, and nobody at home by the fire. */
const jolts = (w: Pick<IsleWorld, 'getState' | 'players'>) => { if (w.players().some((p) => p.self)) { addShake(1); w.getState().triggerHitstop?.(110); } };
/** What both pages do: the leader's and a friend's. `leg` is what the star does now, `returned` that this player has struck it. */
function play(w: Pick<IsleWorld, 'now' | 'spot' | 'sound' | 'getState' | 'players'>, born: number, leg: () => Leg, cracks: () => number, returned: (n: number) => void) {
  let swung: { at: number; from: Local; dir?: Local } | null = null, struckN = -1, outUntil = 0, tried = -Infinity;
  const whose = (l: Leg) => w.players().find((o) => o.id === l.who), mouth = () => mouthAt(w.now() - born, whose(leg())), aim = (l: Leg): Local => { const p = l.does === GOES ? null : whose(l); return p ? { x: p.x, h: p.h - CHEST_M, z: p.z } : mouth(); };
  const star = (): Local | null => { const l = leg(); return l.does === COMES || l.does === GOES ? starAt(l, w.now(), aim(l)) : null; };
  const flies = () => { const l = leg(); return l.does === COMES && l.n !== struckN ? star() : null; };
  function strikes() {
    const s = star()!, l = leg(), p = w.spot(s, 0), at = { x: p.x, y: w.spot({ x: 0, z: 0 }).y + s.h, z: p.z }, { triggerHitstop } = w.getState();
    struckN = l.n; swung = null;
    triggerHitstop?.(60 + 18 * l.heat); addShake(0.5 + 0.1 * l.heat);
    show('flash', 240, { ...at, r: 2.2, color: '#FFE9B0' }); cast('burst', 'fire', at, 460, 1.6 + 0.25 * l.heat);
    w.sound('clang', at, 0.9 + 0.09 * l.heat, 60); w.sound('lanternNote', at, 1 + 0.12 * l.heat, 50);
    returned(l.n);
    return true;
  }
  return {
    aim, star, mouth,
    /** A swing a moment too soon still meets it. */
    early() { const s = flies(); if (s && swung && w.now() - swung.at < VOLLEY.earlyMs && meets(s, swung.from, swung.dir)) strikes(); },
    struck(at: Local, dir: Local) { const s = flies(); if (s) tried = w.now(); if (s && meets(s, at, dir)) return strikes(); swung = { at: w.now(), from: at, dir }; return false; },
    /** This player's own star has come down on them: whether they were too soon or too late, over the place where it burst. */
    missed(at: Point) { showWord({ position: { ...at, y: at.y + 2.1 } }, w.now() - tried < VOLLEY.soonMs ? 'soon' : 'late'); },
    ahead: (at: Local, dir: Local) => { const s = flies(); return !!s && meets(s, at, dir, VOLLEY.near + 2); },
    /** By hand it is as by blade: once, and at the right moment. Whoever only hammered at the key had them all. */
    used(at: Local) {
      const s = flies(), t = w.now();
      if (!s) return false;
      tried = t;
      if (t < outUntil) { outUntil = t + VOLLEY.outMs; return true; }
      if (meets(s, at)) return strikes();
      swung = { at: t, from: at }; outUntil = t + VOLLEY.outMs;
      return true;
    },
    usable: (at: Local) => { const s = flies(); return s && meets(s, at, undefined, VOLLEY.near + 2) ? 'act.lanterns.star' as const : null; },
    king(): StoneKing {
      const l = leg(), k = kingAt(w.now() - born), s = star(), floor = w.spot({ x: 0, z: 0 }).y, at = (p: Local) => { const g = w.spot(p); return { x: g.x, y: floor + p.h, z: g.z, floor: g.y }; };
      return { ...at(k), broken: cracks(), breath: l.does === DRAWS ? Math.min(1, (w.now() - l.at) / l.ms) : l.does === COMES ? 1 : 0, hurt: l.does === RESTS || l.does === FALLS ? Math.max(0, 1 - (w.now() - l.at) / 900) : 0, looks: at(aim({ ...l, does: COMES })),
        star: s ? { ...at(s), heat: l.heat, goes: l.does === GOES } : l.does === DRAWS ? { ...at(mouth()), heat: 0, goes: false, grows: Math.min(1, (w.now() - l.at) / l.ms) } : null };
    },
  };
}

export function volley(w: IsleWorld): Going {
  const born = w.now(), leg: Leg = { n: 0, does: RESTS, who: 0, from: kingAt(0), at: born, ms: 1700, heat: 0 };
  let round = 0, back = 0, turn = 0, best = 0, misses = 0;
  /** What this round asks for. */
  const asks = () => Math.max(1, VOLLEY.rounds[round]! - Math.floor(misses / 2));
  const burnt = new Set<number | string>();
  const turnTo = (does: number, ms: number, from: Local = leg.from) => { Object.assign(leg, { n: leg.n + 1, does, ms, from, at: w.now() }); burnt.clear(); };
  const mouth = () => plays.mouth(), over = (p: Local) => ({ ...w.spot(p), y: w.spot({ x: 0, z: 0 }).y + p.h });
  /** So long to fly from `a` to `b`. */
  const lasts = (a: Local, b: Local, least = 430) => Math.max(least, (Math.hypot(a.x - b.x, a.z - b.z) / (VOLLEY.mps * VOLLEY.faster ** leg.heat)) * 1000);
  function comes() {
    const here = w.players(), p = here[turn++ % here.length];
    if (!p) return;
    leg.who = p.id;
    const from = mouth();
    turnTo(COMES, lasts(from, p), from);
    w.sound('fireworkUp', over(from), 1.25 + 0.06 * leg.heat, 60);
  }
  const plays = play(w, born, () => leg, () => round, (n) => goes(n));
  function goes(n: number) {
    if (leg.does !== COMES || leg.n !== n) return;
    const from = plays.star()!;
    back += 1; leg.heat += 1; best = Math.max(best, back + VOLLEY.rounds.slice(0, round).reduce((a, b) => a + b, 0));
    turnTo(GOES, lasts(from, mouth(), 620), from);
  }
  function draws() { leg.heat = round; back = 0; turnTo(DRAWS, VOLLEY.drawsMs); w.sound('stoneVoice', over(mouth()), 0.8, 60); }
  /** The star is with him: he blows it back, or it cracks him. */
  function met() {
    const at = over(mouth());
    if (back < asks()) { w.sound('stoneLand', at, 1.3, 60); show('flash', 200, { ...at, r: 1.8, color: '#FFB060' }); comes(); return; }
    round += 1; misses = 0;
    cast('burst', 'fire', at, 820, 4 + round); cast('ring', 'fire', at, 520, 5 + round);
    w.sound('crustCrack', at, 0.7, 80); w.sound('stoneRoll', at, 1.1, 60);
    jolts(w);
    if (round >= VOLLEY.rounds.length) { turnTo(FALLS, 1); w.sound('stoneLand', at, 0.7, 90); return; }
    turnTo(RESTS, VOLLEY.restsMs);
    for (let i = 0; i < Math.min(5, Math.round((round + w.at + w.legs - 1) * w.many)); i++) w.send(RAIDERS[w.isle.land], {}, 0.6);
  }
  return {
    tick() {
      if (leg.does !== FALLS || w.now() - leg.at < 1500) return false;
      for (const e of w.up()) { cast('burst', 'fire', e.position, 500, 1.8); w.remove(e); }
      return true;
    },
    frame() {
      const t = w.now(), gone = t - leg.at;
      plays.early();
      if (leg.does === RESTS) { if (gone > leg.ms && w.players().length) draws(); return; }
      if (leg.does === DRAWS) { if (gone > leg.ms) comes(); return; }
      if (leg.does === GOES) {
        const s = plays.star()!;
        for (const e of w.up()) {
          const l = w.local(e.position);
          if (burnt.has(e.id) || Math.hypot(l.x - s.x, l.z - s.z) > 1.9) continue;
          burnt.add(e.id); GameMethods.damageMob?.(e.id, Math.ceil(e.maxHealth * 0.7), 'fireball', 'player-dot');
        }
        if (gone > leg.ms) met();
        return;
      }
      if (leg.does !== COMES) return;
      const p = w.players().find((o) => o.id === leg.who);
      // A friend's word that they struck it is on its way for a while.
      if (p && gone < leg.ms + (p.self ? (onItsWay() ? VOLLEY.hangsMs : 0) : 650)) return;
      if (p) {
        // It throws them towards the middle: thrown back each time, a boy stood among the trees at the island's edge in the end and saw no star come.
        // From no farther out than halfway to the brim: past it there is no ground for the blow to be on, and it hurt nobody.
        const at = w.spot(p), far = Math.hypot(p.x, p.z), out = Math.min(0.8, (edgeOf(w.isle, Math.atan2(p.x, p.z)) - far) / 2), k = 1 + Math.max(0, out) / Math.max(1, far), from = w.spot({ x: p.x * k, z: p.z * k });
        castHazard({ kind: 'slam', x: from.x, y: at.y, z: from.z, r: VOLLEY.r, warnMs: 1, damage: Math.round(w.health() * VOLLEY.hurts) });
        cast('burst', 'fire', { ...at, y: at.y + 0.8 }, 560, VOLLEY.r + 0.6); w.sound('fireworkBurst', at, 0.8, 60); w.sound('stoneLaugh', over(mouth()), 0.9, 70);
        if (p.self) plays.missed(at);
      }
      misses += 1; leg.heat = 0; turnTo(RESTS, 900);
    },
    view: () => ({ line: 'lanterns.volley', share: Math.min(1, best / BLOWS) }),
    struck: plays.struck, ahead: plays.ahead, used: plays.used, usable: plays.usable, king: plays.king,
    ring: (n) => goes(n),
    more: () => [leg.n, leg.does, leg.who, Math.round(leg.from.x * 20) / 20, Math.round(leg.from.h * 20) / 20, Math.round(leg.from.z * 20) / 20, Math.round(leg.ms), leg.heat, round],
  };
}
/** The same on a friend's page, from what the leader says of it: the star flies here by this page's own clock, and what this player strikes goes to the leader. */
export function volleyTold(w: Pick<IsleWorld, 'now' | 'spot' | 'sound' | 'getState' | 'players'>, says: () => readonly number[] | null, strike: (n: number) => void): Partial<Going> {
  const born = w.now(), leg: Leg = { n: -1, does: RESTS, who: 0, from: kingAt(0), at: born, ms: 1700, heat: 0 };
  let round = 0;
  function hears() {
    const s = says();
    if (!s || s[0] === leg.n) return;
    const was = leg.does, whom = leg.who;
    Object.assign(leg, { n: s[0], does: s[1], who: s[2], from: { x: s[3]!, h: s[4]!, z: s[5]! }, at: w.now(), ms: s[6], heat: s[7] });
    const at = { ...w.spot(leg.from), y: w.spot({ x: 0, z: 0 }).y + leg.from.h };
    if (leg.does === COMES) w.sound('fireworkUp', at, 1.25 + 0.06 * leg.heat, 60);
    if (leg.does === DRAWS) w.sound('stoneVoice', at, 0.8, 60);
    if (s[8]! > round) { round = s[8]!; w.sound('crustCrack', at, 0.7, 80); jolts(w); } else if (was === COMES && leg.does === RESTS) { w.sound('stoneLaugh', at, 0.9, 70); const p = w.players().find((o) => o.self && o.id === whom); if (p) plays.missed(w.spot(p)); }
    round = s[8]!;
  }
  const plays = play(w, born, () => leg, () => round, strike);
  return { frame() { hears(); plays.early(); }, struck: plays.struck, ahead: plays.ahead, used: plays.used, usable: plays.usable, king: plays.king };
}
