// snareChannel.ts: the binding under way, for whoever draws it (scatter/ScatterView.tsx). player/snare.ts writes it every frame, so it is not in the store.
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

// Light winds up round a creature that has just joined, or been made of two.
let _ceremony: (Point & { colour: string }) | null = null;
export function fireBindCeremony(pos: Point, colour = SOULBIND_JADE) { _ceremony = { x: pos.x, y: pos.y, z: pos.z, colour }; }
export function consumeBindCeremony() { const c = _ceremony; _ceremony = null; return c; }
