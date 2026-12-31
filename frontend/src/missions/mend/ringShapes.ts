// ringShapes.ts: the shapes of the great broken ring before the Hearth (RingView.tsx), and where its parts stand.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PIECES } from '../../game/story.ts';
import { stocked, type Stocked } from '../stock.ts';
import { arc, RING, signShape, SIGNS, type Arc } from './arcs.ts';
import { courtOf, stepsOf } from './sealShapes.ts';

/** The story in its order: the pieces' order too, from the foot up, a side at a time. */
export const PARTS = PIECES;
export type Part = typeof PARTS[number];
/** Which joint each piece stands on (arcs.ts arc). */
export const JOINT: Readonly<Record<Part, number>> = Object.freeze({ bell: 5, mirror: 0, pup: 4, tower: 1, maps: 3, giant: 2 });

/** The steps under it, and its middle's height over the ground. */
export const STEPS = Object.freeze({ ends: Object.freeze([5.5, 4.7, 3.9]), rise: 0.27 });
export const MIDDLE = STEPS.ends.length * STEPS.rise + RING.in - 0.04;
/** The stones that lead away: how far before the ring's middle, and round. */
export const WAY = Object.freeze({ far: 6.75, r: 0.62, h: 0.13 });
export const wayAt = (i: number) => { const a = (i - 2) * 0.36; return { x: Math.sin(a) * WAY.far, z: Math.cos(a) * WAY.far }; };

export const signs = Object.fromEntries(Object.keys(SIGNS).map((id) => [id, stocked(`sign ${id}`, () => signShape(id))]));
export const arcs = Object.fromEntries(PARTS.map((id) => [id, stocked(`arc ${id}`, () => arc(JOINT[id], signs[id]()))])) as Record<Part, Stocked<Arc>>;
export const steps = stocked('ring steps', () => stepsOf(STEPS.ends, STEPS.rise));
/** The old court it stands in, out to its kerb. */
export const court = stocked('ring court', () => courtOf(STEPS.ends[0], 8.05));
/** The stones that lead away, in one mesh, a little sunk. */
export const ways = stocked('ring ways', () => mergeGeometries(PARTS.slice(0, 5).map((_, i) => { const { x, z } = wayAt(i); return new THREE.CylinderGeometry(WAY.r - 0.05, WAY.r + 0.03, WAY.h + 0.3, 28).rotateY(i).translate(x, (WAY.h - 0.3) / 2, z); })));
