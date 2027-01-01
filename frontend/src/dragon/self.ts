// self.ts: what the steps of the dragon's frame share. `Self` is the dragon between two frames, one a mount; `Frame` is this one. The steps
// read and write both, React neither: nothing here may ask for a redraw, but `balls.show` and `pools.show`, when one more or one less is to be drawn.
// The fight's own record is game/bossCombat.ts, which every page keeps; the steps and their order are in Dragon.tsx.
import { Color, type Camera, type BufferGeometry, type Group, type Mesh, type MeshBasicMaterial, type Object3D, type Vector3 } from 'three';
import type { ComponentProps, RefObject } from 'react';
import type { Flight } from '../game/dragonMoves.ts';
import type { DragonHold } from '../render/lookbookState.ts';
import type { Point, Triple } from '../types/place.ts';
import type { DragonBody } from './Body.tsx';
import { makeFire } from '../render/puffFire.tsx';
import type { Decal } from './marks.ts';
import type { Flier } from './flight.ts';
import type { DragonStepped } from './step.ts';

export type Glow = Mesh<BufferGeometry, MeshBasicMaterial>;
export interface Fireball { id: number; flight: Flight; position: Vector3; mark: Decal; markY: number; /** Caps a flight that somehow never arrives. */ life: number }
export interface Pool { id: number; position: Vector3; life: number; lastDamageTime: number; /** World ms: until then its ring only warns. */ telegraphUntil: number }
/** What is in the air or on the ground now, the meshes that draw it, and how to draw another list. */
interface Drawn<T, M> { all: T[]; meshes: Map<number, M>; show: (all: T[]) => void }
const drawn = <T, M>(): Drawn<T, M> => ({ all: [], meshes: new Map(), show: () => {} });

/** `at` is the encounter's own word on where it is. */
export function makeSelf(at: RefObject<Triple | null>) {
  return {
    at,
    group: null as Group | null,
    /** What its fire is told to burn like (Body.tsx). */
    glow: { current: null } as ComponentProps<typeof DragonBody>['headMatRef'],
    /** Its place this frame and its lean, written in place. */
    place: { x: 0, y: 0, z: 0, yaw: 0, vy: 0 } as Flier,
    lean: { pitch: 0, roll: 0 },
    /** Seconds it still flashes red for the last hit. */
    flash: 0,
    /** What burns: the breath, the fireballs' trails and bursts, the lava. */
    fire: makeFire(520),
    /** One attacker may hurt a player twice a second (store/hero.ts damagePlayer), and the breath burns oftener: its licks take turns. */
    lick: 0,

    /** The marks on the ground, one mesh a shape, one shown at a time while a windup runs; `pose` is the lookbook's held tell it stands for. */
    marks: {} as { [Shape in Decal['shape']]?: Glow | null },
    shown: { mesh: null as Glow | null, shape: null as Decal['shape'] | null, until: 0, windupMs: 0, pose: null as DragonHold | null },

    /** How it comes and goes (fall.ts): the world ms it was stepped at last and when it came, whether it is all there yet, whether it has met the ground
     *  in its fall, the bones the fire comes out at, and what of it shines through its hide. */
    felled: { at: 0, cameAt: 0, whole: false, down: false, bones: [] as Object3D[], within: { hurt: 0, light: new Color() } },
    /** The rain of fire still to be let go. */
    rain: [] as { at: Point; due: number }[],
    balls: drawn<Fireball, Group>(),
    pools: drawn<Pool, Mesh>(),
    /** What the next of them is called: random names met in React's keys. */
    next: 0,
    /** The last bursts, for a spec to read. */
    bursts: { count: 0, log: [] as { x: number; z: number; hit: boolean; at: { x: number; z: number } }[] },
  };
}
export type Self = ReturnType<typeof makeSelf>;

export interface Frame {
  /** World ms, and world seconds since the last frame. */
  now: number; delta: number;
  /** The picture's own clock, seconds. */
  clock: number;
  camera: Camera;
  tier: number; phase: number;
  /** The mount's group, which is there or there is no frame. */
  group: Group;
  /** What came of its step (step.ts), once it has taken it. */
  did: DragonStepped;
}

export const finite = (y: number | null | undefined): y is number => Number.isFinite(y);
/** The stagger pose: head down. */
export const STAGGER_PITCH = 0.3;
