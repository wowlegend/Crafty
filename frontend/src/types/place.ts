/** The ways the game writes a place. */
import type { Vector3 } from 'three';

export interface Flat { x: number; z: number }
export interface Point extends Flat { y: number }
export type Triple = readonly [x: number, y: number, z: number];
export type Place = Point | Vector3 | Triple | number[];
