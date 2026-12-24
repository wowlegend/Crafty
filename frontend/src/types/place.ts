/** The ways the game writes a place. */
import type { Vector3 } from 'three';

export interface Flat { x: number; z: number }
export interface Point extends Flat { y: number }
/** Where a save stands the player. `stood`: something firm was under them, so a load waits for it (player/place.ts). */
export interface SavedSpot extends Point { stood?: true }
export type Triple = readonly [x: number, y: number, z: number];
export type Place = Point | Vector3 | Triple | number[];
