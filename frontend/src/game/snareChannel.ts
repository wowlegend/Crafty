/**
 * snareChannel.ts — S2-B3-M4: the TRANSIENT channel-state bridge.
 * player/snare.ts writes {channeling, targetId, progress, from, to} per frame; scatter/ScatterView.tsx
 * reads it in useFrame. Zero store writes per frame (Game-Loop-Isolation). Single slot.
 */
import type { EntityId } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';

/** Soulbind's own green: the thread, the light round a creature that joins, and a little of its body from then on. */
export const SOULBIND_JADE = '#3DFFB0';

/** `progress` from 0 to 1. */
export interface SnareState { channeling: boolean; targetId: EntityId | null; progress: number; from: Point; to: Point }
const _snare: SnareState = { channeling: false, targetId: null, progress: 0, from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 } };
export function writeSnareState(s: SnareState) { Object.assign(_snare, s); }
export function readSnareState(): Readonly<SnareState> { return _snare; }
export function clearSnareState() { _snare.channeling = false; _snare.targetId = null; _snare.progress = 0; }

// S2-B3 feel pass: the BIND CEREMONY one-shot — fired on
// bind AND on fusion; scatter/ScatterView.tsx winds light up round the creature.
let _ceremony: Point | null = null;
export function fireBindCeremony(pos: Point) { _ceremony = { x: pos.x, y: pos.y, z: pos.z }; }
export function consumeBindCeremony() { const c = _ceremony; _ceremony = null; return c; }
