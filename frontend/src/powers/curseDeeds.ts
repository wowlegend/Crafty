// curseDeeds.ts: what the runes with a price do that a moment can do (curses.ts names them). Three are kept where the game does what they change:
// Blood Price in what a spell costs (spells.ts), Thimble in the hero's size (form.ts, titan.ts), Planted Feet in the roll (player/dodge.ts).
import type { Mob } from '../ecs/entity.ts';
import { worldNow } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { fling } from './bodies.ts';
import { awake, cursed, woken } from './build.ts';
import { bladeHolds, lightBlade } from './caster.ts';
import type { Curse } from './curses.ts';
import { breakIt, nearest } from './deeds.ts';
import { S, flat, me, onFloor, shake, wave, type Deed } from './runes/kit.ts';
import { later, show } from './stage.ts';
import { drink } from './ward.ts';
import { goesOff, pounds, sound } from './weight.ts';

/** Life that a bargain takes: never the last of it. */
export function bleed(share: number) {
  const s = S(), hp = s.playerHealth ?? 0, left = Math.max(1, Math.round(hp - s.maxHealth * share));
  if (left < hp) useGameStore.setState({ playerHealth: left });
}

// ---- Followed: lightning looks for you
const LOOKS_MS = 4600, FALLS_MS = 1000, FALL_M = 3.3;
let next = 0, spot: { x: number; y: number; z: number; at: number } | null = null;
const followed: Deed = {
  step() {
    const p = me(), now = worldNow();
    if (!p) return;
    if (!spot) {
      if (now < next) return;
      if (!nearest(p, 11, undefined, 6).length) { next = Math.max(next, now + 900); return; }
      spot = { ...onFloor(p), at: now };
      show('ring', 'storm', spot, FALLS_MS, FALL_M);
      show('motes', 'storm', { ...spot, y: spot.y + 0.4 }, 500, 1.4);
      sound('zap', spot, 0.5, 30);
      return;
    }
    if (now - spot.at < FALLS_MS) return;
    const at = spot;
    spot = null;
    next = now + LOOKS_MS;
    show('bolt', 'storm', { x: at.x + 1.5, y: at.y + 17, z: at.z - 1 }, 420, 2.4, at);
    show('arrive', 'storm', at, 520, FALL_M);
    sound('thunder', at, 1.2, 60);
    goesOff('storm', 2, at);
    wave(at, FALL_M, 2.4, 'storm', { force: 4, toss: 1.4, stagger: 900 });
    if (flat(p, at) > 2.2) { if (flat(p, at) < 5) lightBlade('storm'); return; }
    lightBlade('storm');
    S().damagePlayer?.(Math.round(S().maxHealth * 0.12), 'lightning', null, 'followed');
  },
  clear() { spot = null; },
};

// ---- Giant's Arm: every heavy blow is one, and must not miss
/** One: whether the ground it broke met anybody, and whether the blade did, which has more to meet (a crust, a bell, an animal); null until that is known. */
interface Swung { ground: boolean | null; blade: boolean | null }
let last: Swung = { ground: null, blade: null };
function owes(b: Swung) {
  const p = me();
  if (b.ground !== false || b.blade !== false || !p) return;
  bleed(0.1);
  show('burst', 'steel', { x: p.x, y: p.y + 0.3, z: p.z }, 260, 1.2);
  sound('parry', p, 0.5, 20);
}
const arm: Deed = {
  down(b, _n, taken) {
    if (!b.heavy) return false;
    const p = me();
    if (!p) return false;
    const it: Swung = { ground: null, blade: taken ? false : null }; // no blade falls where a power has taken the blow
    last = it;
    const at = onFloor({ x: p.x + b.dir.x * 2.6, y: p.y - 0.6, z: p.z + b.dir.z * 2.6 }), el = bladeHolds();
    later(70, () => {
      show('burst', 'dust', at, 460, 4.2);
      show('ring', el ?? 'steel', at, 560, 5.2);
      pounds(at, 5);
      shake(2.2);
      const near = nearest(at, 5, undefined, 4);
      for (const e of near) breakIt(e, { x: e.position.x - p.x, z: e.position.z - p.z, y: 0.15 });
      const met = wave(at, 5, 1.7, el, { arm: true, force: 5, toss: 2.4, stagger: 1100 });
      it.ground = met > 0 || near.length > 0;
      owes(it);
    });
    return false;
  },
  done(b, landed) { if (b.heavy && last.blade === null) { last.blade = landed; owes(last); } },
};

// ---- Cold Ash: rest mends nothing, and every kill does
const ash: Deed = { killed() { drink(Math.round(S().maxHealth * 0.14)); } };

// ---- Hungry Heart: it stays for as long as it is fed, and eats you meanwhile; but only while there is anybody to feed it with
const FED_MS = 7000, SMELLS_M = 34;
let ate = 0;
/** The beast is a Heart too, whose time player/roar.ts keeps. */
const isUp = () => woken() || !!S().beastFormActive;
const hungry: Deed = {
  killed() {
    if (!isUp()) return;
    if (woken()) awake.until = Math.max(awake.until, worldNow() + FED_MS); else GameMethods.feedForm?.(FED_MS / 1000);
    show('motes', 'fire', me() ?? { x: 0, y: 0, z: 0 }, 420, 1.4);
  },
  step(dt) { const p = me(); if (!isUp() || !p || !nearest(p, SMELLS_M, undefined, 30).length) { ate = 0; return; } ate += dt; if (ate < 0.5) return; ate -= 0.5; bleed(0.012); },
};

/** Planted Feet: a blow the guard stops goes back into everybody near. */
export function guarded(by: Mob | null) {
  const p = me();
  if (!cursed('rooted') || !p) return;
  const el = bladeHolds(), at = { x: p.x, y: p.y - 0.85, z: p.z };
  show('ring', el ?? 'steel', at, 460, 4.6);
  show('burst', el ?? 'steel', { ...at, y: p.y + 0.1 }, 320, 2);
  pounds(at, 4);
  if (by && !by.dyingUntil) {
    breakIt(by, { x: by.position.x - p.x, z: by.position.z - p.z, y: 0.1 });
    fling(by, { x: by.position.x - p.x, z: by.position.z - p.z, y: 0.12 }, 'player', 1.3);
  }
  wave(at, 4.6, 1.4, el, { arm: true, force: 5, toss: 1.8, stagger: 1200 });
}

export const CURSE_DEEDS: Readonly<Partial<Record<Curse, Deed>>> = { followed, arm, ash, hungry };
