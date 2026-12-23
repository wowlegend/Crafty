// heroKit.ts: what a traveller fights with: the moves of the weapon in hand, laid over the ones every weapon shares, fetched when they are
// first needed. The clips are the motion's (src/motion); what each does to whom it meets is moves/shapes.ts.
import * as THREE from 'three';
import { joinMotion, loadMotion, type Motion } from '../motion/pack.ts';
import type { Style } from '../game/weapons.ts';
import { cloneSkinned } from '../render/cloneSkinned.js';
import { HERO_SHAPES, armShapes } from './moves/shapes.ts';
import { movesOf } from './recorded.ts';
import type { Move } from './types.ts';
import shared from '../motion/packs/hero.bin?url';
import sword from '../motion/packs/hero-sword.bin?url';
import knives from '../motion/packs/hero-knives.bin?url';
import spear from '../motion/packs/hero-spear.bin?url';
import axe from '../motion/packs/hero-axe.bin?url';
import great from '../motion/packs/hero-great.bin?url';
import hammer from '../motion/packs/hero-hammer.bin?url';

const PACKS: Readonly<Record<Style, string>> = { sword, knives, spear, axe, great, hammer };

export interface Kit { style: Style; motion: Motion; moves: Record<string, Move> }
const kits = new Map<string, Promise<Kit>>();

/** The moves of `style` for the traveller whose model is `scene`. `long`: how much further than its kind this one reaches. */
export function kitOf(scene: THREE.Object3D, style: Style, long = 1): Promise<Kit> {
  const key = `${scene.uuid}|${style}|${long}`;
  let k = kits.get(key);
  if (!k) {
    k = Promise.all([loadMotion(shared), loadMotion(PACKS[style])]).then(([all, own]) => {
      const motion = joinMotion(all, own), root = cloneSkinned(scene) as THREE.Object3D, body = new THREE.Group();
      body.add(root);
      root.position.y = -(root.getObjectByName('root')?.position.y ?? 0);
      const { fists } = scene.userData as { fists: { R: { shaft: number[] } } };
      return { style, motion, moves: movesOf(style, { ...HERO_SHAPES, ...armShapes(style, long) }, body, root, motion, { bone: 'grip_R', shaft: fists.R.shaft }) };
    });
    kits.set(key, k);
    k.catch(() => kits.delete(key));
  }
  return k;
}
