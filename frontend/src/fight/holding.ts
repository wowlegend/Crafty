// holding.ts: a weapon that is held back for a great blow, told to the effects each frame from the hand that has it: the hero's own or a friend's.
import * as THREE from 'three';
import { LIGHT, type Cast } from '../powers/elements.ts';
import { heldBlade } from '../render/heldItems.js';
import { weaponMoves } from '../game/weapons.ts';
import type { Effects } from './effects.ts';
import type { Fighter } from './fighter.ts';
import type { Held, RGB } from './gather.ts';

const rgb = (hex: string): RGB => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const seen = new Map<string, RGB>(), light = (hex: string) => { let c = seen.get(hex); if (!c) seen.set(hex, c = rgb(hex)); return c; };
const told = new WeakMap<Fighter, Held>();
/** How long what lies along the hand's +z is, beside the model of it (FightHero.tsx, net/ui/Friends.tsx). */
const LONGER = 1.15;

/** Each frame that `f` is drawn: whether they hold for one, or have just let it go, is asked here. `f` has `weapon` in `hand`; `lit`: what the blade is alight with. */
export function holdsBack(fx: Effects, f: Fighter, hand: THREE.Object3D, weapon: string | null | undefined, lit: Cast | null, eyes: boolean, size = 1) {
  const m = f.move, goes = m?.held && f.ms < m.live[m.live.length - 1][1] ? m.held : 0;
  if (m?.clip !== 'charge' && !goes) return;
  const steel = heldBlade(weapon), { style, trail } = weaponMoves(weapon ?? undefined), [from, to] = steel ? [steel.edge[0], steel.edge[1]] : [0.1, 0.9];
  let h = told.get(f);
  if (!h) told.set(f, h = { ms: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), x: 0, y: 0, z: 0, glow: [1, 1, 1], core: [1, 1, 1], head: false, eyes: false, goes: 0 });
  if (!goes) h.ms = f.ms;
  h.goes = goes; h.x = f.x; h.y = f.y; h.z = f.z; h.eyes = eyes;
  h.head = style === 'axe' || style === 'hammer';
  h.glow = light(lit ? LIGHT[lit].glow : trail ?? LIGHT.steel.glow); h.core = light(lit ? LIGHT[lit].core : LIGHT.steel.core);
  hand.updateWorldMatrix(true, false);
  h.from.set(0, 0, from * LONGER * size).applyMatrix4(hand.matrixWorld);
  h.to.set(0, 0, to * LONGER * size).applyMatrix4(hand.matrixWorld);
  fx.gathers(f, h);
}
