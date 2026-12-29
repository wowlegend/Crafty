// cataclysm.ts: what a rune (powers/runes/weave.ts) or the Rift's boons (missions/rift/powers.ts) bring down on a place:
//   fire       a meteor
//   ice        a blizzard's heart: everything near it freezes
//   lightning  a storm that strikes one monster after another
//   arcane     a black hole that draws them in, then bursts
// Stepped on the world's clock by arms/ArmsVfx.jsx, which draws `sky`.
import * as THREE from 'three';
import type { VoiceName } from '../audio/voiceNames.ts';
import type { Point } from '../types/place.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { GameMethods } from '../GameMethods.ts';
import { isHostile } from '../combat/targeting.ts';
import { freezeMob } from '../game/frost.ts';
import { GREAT, rings, ringsRound } from '../game/spellRings.ts';
import { slideMob } from '../game/mobSlide.ts';
import { HITSTOP } from '../game/trauma.ts';
import { worldNow } from '../game/worldClock.ts';
import { playerBlow } from '../combat/damage.js';
import type { PlayerId } from '../net/messages.ts';
import { mayFlash, mayShake, maySound } from '../net/gentle.ts';
import { stage, stand, type Mirrored } from '../powers/stage.ts';
import { spreadsTo } from '../world/onTheGround.ts';
import { reached, reachesDragon, dragonOnLine, lightning, show } from './armsWorld.ts';
import { freezeSea } from './iceWalk.ts';
import { hurtDragon, stagger } from './strike.ts';

/** `mult` on the player's light blow, `r` its reach in metres, `ms` how long it takes. */
export const CATACLYSMS = Object.freeze({
  burning: Object.freeze({ mult: 3, r: 6.5, ms: 620, spark: 'fireball' }),
  frozen: Object.freeze({ mult: 1, r: 8, ms: 0, holdMs: 3500, spark: 'iceball' }),
  conductive: Object.freeze({ mult: 1.35, r: 10, ms: 5200, everyMs: 450, spark: 'lightning' }),
  resonant: Object.freeze({ mult: 2.6, r: 11, ms: 2300, burstR: 5.5, spark: 'arcane' }),
});

export type CataclysmKind = keyof typeof CATACLYSMS;
type Kind = CataclysmKind;
interface Cataclysm extends Point, Mirrored { kind: Kind; at: number; u: number; next: number }
/** Those going on now; `u` runs 0 to 1 for the picture, `next` is when a storm or a hole acts again. */
export const sky: Cataclysm[] = [];

const sound = (name: VoiceName, c: Point, rate = 1) => { if (!stage.theirs || maySound()) useGameStore.getState().playSpatialSound?.(name, [c.x, c.y, c.z], rate, 60); };
/** Whom it gets to from where it comes down: it stops at a wall, as every blow does. */
const near = (c: Point, r: number) => [...reached(c.x, c.y, c.z, r, 6)].filter((e) => isHostile(e) && spreadsTo(c, e));
const nearDragon = (c: Point, r: number) => dragonOnLine(c.x, c.y, c.z, 0, 0, 0, r) && reachesDragon(useGameStore.getState().getMobFloor, { x: c.x, y: c.y + 1, z: c.z });

const isKind = (kind: string): kind is Kind => Object.hasOwn(CATACLYSMS, kind);

/** `theirs`: a friend called it, and here it only shows. */
export function startCataclysm(kind: string, pos: Point, theirs?: PlayerId) {
  if (!isKind(kind) || !pos) return;
  const c: Cataclysm = { kind, at: worldNow(), x: pos.x, y: pos.y, z: pos.z, u: 0, next: 0, theirs };
  stand(sky, 4, c);
  sound(kind === 'conductive' ? 'thunder' : kind === 'burning' ? 'ignite' : kind === 'frozen' ? 'freeze' : 'rune', c, 0.7);
}

function blast(c: Cataclysm, r: number, mult: number, { shove, toss, color }: { shove: number; toss: number; color: string }) {
  const s = useGameStore.getState();
  const blow = playerBlow(s) * mult;
  show('quake', 800, { x: c.x, y: c.y + 0.1, z: c.z, r, color, seed: Math.random() });
  show('flash', 420, { x: c.x, y: c.y + 0.8, z: c.z, r: r * 0.6, color });
  if (c.theirs !== undefined) { if (mayShake()) s.triggerCameraShake?.(0.8); return; }
  s.triggerCameraShake?.(2);
  s.triggerHitstop?.(HITSTOP.heavy * (s.juiceIntensity ?? 1));
  for (const e of near(c, r)) {
    if (c.kind === 'burning') GameMethods.burnMob?.(e); // before the blow, which would shatter what the fire melts
    GameMethods.damageMob?.(e.id, Math.round(blow), CATACLYSMS[c.kind].spark);
    if (e.health > 0) stagger(e, 1100);
    slideMob(e, e.position.x - c.x, e.position.z - c.z, shove, worldNow(), toss);
  }
  if (nearDragon(c, r)) hurtDragon(Math.round(blow * 1.4), CATACLYSMS[c.kind].spark);
}

/** One frame, `dt` world seconds. */
export function stepCataclysms(dt: number) {
  if (!sky.length || dt <= 0) return;
  step();
  stage.hush = stage.theirs = false;
}
function step() {
  const now = worldNow();
  const s = useGameStore.getState();
  for (let i = sky.length - 1; i >= 0; i--) {
    const c = sky[i], own = c.theirs === undefined;
    const k = CATACLYSMS[c.kind];
    stage.theirs = !own;
    stage.hush = !own || !!c.told; // friends' pages make the rest of it for themselves
    const age = now - c.at;
    c.u = k.ms ? Math.min(1, age / k.ms) : 1;
    if (c.kind === 'conductive' && age >= c.next && age < k.ms) {
      c.next = age + CATACLYSMS.conductive.everyMs;
      const among = near(c, k.r);
      const e = among[Math.floor(Math.random() * among.length)];
      const to = e?.position ?? { x: c.x + (Math.random() - 0.5) * k.r, y: c.y, z: c.z + (Math.random() - 0.5) * k.r };
      if (!e && own) rings({ x: to.x, y: to.y + 1, z: to.z });
      lightning({ x: to.x + (Math.random() - 0.5) * 3, y: c.y + 13, z: to.z + (Math.random() - 0.5) * 3 }, { x: to.x, y: to.y + 0.3, z: to.z }, 2.4);
      const blow = Math.round(playerBlow(s) * k.mult);
      if (!own) { /* their page's */ } else if (e) { GameMethods.damageMob?.(e.id, blow, 'lightning', 'player-dot'); if (e.health > 0) stagger(e, 350); }
      else if (nearDragon(c, k.r)) hurtDragon(Math.round(blow * 0.3), 'lightning', 'player-dot'); // it is alone, and takes every bolt
      sound('zap', to, 0.8 + Math.random() * 0.4);
    } else if (c.kind === 'resonant') {
      if (own) for (const e of near(c, k.r)) {
        if (e.gripped && e.elite === 'captain') continue;
        const d = Math.hypot(e.position.x - c.x, e.position.z - c.z);
        if (d > 1) slideMob(e, c.x - e.position.x, c.z - e.position.z, (d - 0.8) * (0.25 + 0.45 * c.u), now); // ever faster as it closes
        stagger(e, 300);
      }
      if (age >= c.next) { c.next = age + 450; show('whirl', 800, { x: c.x, y: c.y + 0.5, z: c.z, r: k.r * (1 - 0.7 * c.u), color: '#A66BFF' }); }
    }
    if (age < k.ms) continue;
    sky.splice(i, 1);
    // It comes from over the tallest thing there, and lands on that.
    if (own) ringsRound(c, c.kind === 'resonant' ? CATACLYSMS.resonant.burstR : k.r * 0.7, 12, GREAT);
    if (c.kind === 'burning') {
      if (own || mayFlash(c, 6)) s.triggerGPUSparks?.(new THREE.Vector3(c.x, c.y + 0.6, c.z), '#FF8A3A', 140, 'fireball', null, own ? 'blow' : 'glint');
      sound('slam', c, 0.6);
      sound('magicExplosion', c, 0.8);
      blast(c, k.r, k.mult, { shove: 2.6, toss: 1.8, color: '#FF7A2A' });
    } else if (c.kind === 'resonant') {
      if (own || mayFlash(c, 6)) s.triggerGPUSparks?.(new THREE.Vector3(c.x, c.y + 0.8, c.z), '#B36BFF', 110, 'arcane', null, own ? 'blow' : 'glint');
      sound('magicExplosion', c, 0.7);
      blast(c, CATACLYSMS.resonant.burstR, k.mult, { shove: 3, toss: 2, color: '#B36BFF' });
    } else if (c.kind === 'frozen') {
      show('nova', 1000, { x: c.x, y: c.y + 0.1, z: c.z, r: k.r });
      freezeSea(c.x, c.z, k.r);
      if (own || mayShake()) s.triggerCameraShake?.(own ? 1.3 : 0.5);
      if (!own) continue;
      const blow = Math.round(playerBlow(s) * k.mult);
      for (const e of near(c, k.r)) {
        GameMethods.damageMob?.(e.id, blow, 'iceball', 'player-dot');
        if (e.health > 0) freezeMob(e, now, CATACLYSMS.frozen.holdMs);
      }
      if (nearDragon(c, k.r)) hurtDragon(blow * 2, 'iceball');
    }
  }
}

export function resetCataclysms() { sky.length = 0; }
