// self.ts: what the steps of the player's frame share. `Self` is the player between two frames, one a mount; `Frame` is this one,
// filled in step by step. The steps read and write both, React neither: nothing here may ever ask for a redraw.
// The steps, and the order they go in, are in Player.tsx.
import { Vector3, type Group, type PerspectiveCamera } from 'three';
import type { RootState } from '@react-three/fiber';
import type Rapier from '@dimforge/rapier3d-compat';
import type { CapsuleSize, formLocomotion } from '../game/beasts.ts';
import type { Anchor } from '../game/spawnPlacement.ts';
import type { TransformCam } from '../game/transformCam.ts';
import type { Strike } from '../arms/strike.ts';
import type { PlayerBody } from '../store/gameState.ts';
import type { Input } from '../input/inputState.ts';
import type { GameMethods } from '../GameMethods.ts';
import type { rideLoco } from '../pets/ride.ts';
import type { stanceFrame } from '../game/combatStance.ts';
import type { travelPlayer } from '../travel/playerTravel.ts';
import type { Flat, Point } from '../types/place.ts';
import type { Sees } from './probe.ts';
import { makeTransformState } from '../game/beastTransform.ts';
import { makeSoulbindState } from '../game/soulbind.ts';
import { Wedge } from '../game/grounding.ts';
import { makeStuckWatch } from '../game/stuckInRock.ts';
import { makeKick } from '../game/cameraKick.ts';
import { makeTravel } from '../travel/travel.ts';
import { Follow } from '../fight/follow.ts';

/** No run left over. */
export const STOPPED: Readonly<Flat> = Object.freeze({ x: 0, z: 0 });

/** What the hands in the player's own eyes are doing (Hands.tsx). */
export type Attack = 'melee' | 'spell' | null;
/** A blow on its way down; `nova` is Everfrost's, which freezes everything about the player. */
export type Blow = Strike & { nova?: boolean };

export function makeSelf(rapier: typeof Rapier, world: Rapier.World, camera: PerspectiveCamera) {
  const body = { current: null as PlayerBody | null };
  return {
    rapier, world, camera, body,
    /** Its parent is the RigidBody's own Object3D: the side of the body that is drawn. */
    anchor: { current: null as Group | null },
    controller: null as Rapier.KinematicCharacterController | null,
    /** Every collider but the player's own. */
    others: ((collider) => {
      const parent = collider.parent();
      return !parent || parent.handle !== body.current?.handle;
    }) as Sees,

    // How it moves
    velocityY: 0,
    /** It danced in the frame before (game/dances.ts). */
    danced: false,
    /** Smoothed: the walk's own speed over the ground. */
    planar: STOPPED as Flat,
    /** A shove, running down. */
    knockback: new Vector3(),
    /** A speed up or down that a power asked for, taken by the next frame's fall. */
    loft: null as number | null,
    /** Off the ground under the sea overhead (world/law.ts): how high over it they swim, metres. */
    swimsOver: 0,
    /** The kite and the hook: what replaces the walk while it is on. */
    travel: makeTravel(),
    dodge: { isActive: false, /** Seconds. */ duration: 0.4, /** The part of it nothing hurts in. */ iframeDuration: 0.2, timeElapsed: 0, direction: new Vector3(), cooldown: 0.8, lastDodgeTime: 0 },

    // What it stands on, seconds of performance.now
    lastGroundedAt: 0,
    /** Where they last stood on the land, and when they last fell out of the world (place.ts). */
    stood: null as Point | null, fellOutAt: -Infinity,
    lastJumpPress: null as number | null,
    prevJumpIntent: false,
    /** Until when wet feet haul up a steep bank (game/grounding.ts), and whether the controller is set to climb one. */
    haulUntil: 0,
    hauls: false,
    /** Whether they ran out over a hole that is the way down, where nothing lifts them out again (footing.ts). */
    drops: false,
    /** How long something has held up their walk, seconds (stride.ts sweep). */
    stopped: 0,
    wedge: new Wedge(),
    /** Whether they have walked for two seconds and come nowhere. */
    shut: new Wedge(2, 0.4),
    /** When the body last swam and last made a stroke; the water's face over it then; whether it swims, and went under by choice. */
    wet: { at: -9, stroke: 0, face: NaN, on: false, dives: false },
    /** Whether the eye was last left under open water (store.submerged). */
    under: false,
    lastStep: 0,
    /** The last footfall of a gallop was the second of its pair (view.ts). */
    gathered: false,
    prevGrounded: true,
    /** How fast it was coming down the frame before. */
    fell: 0,

    // The fight
    lastAttackTime: 0,
    blows: [] as { s: Blow; at: number }[],
    asBeast: false,
    /** The heavy's READY tick plays once a charge. */
    heavyReady: false,
    /** The last `lastHitDir.t` answered, so one hit is one kick of the view. */
    seenHit: 0,
    hands: { attack: null as Attack, seen: null as Attack, start: { current: 0 }, group: { current: null as Group | null }, show: null as ((attack: Attack, ms: number) => void) | null, /** Asks for their models. */ want: null as (() => void) | null, /** Frames they were to be drawn in. */ drawn: 0 },

    // The beast (roar.ts) and the bound (snare.ts)
    roar: makeTransformState(),
    prevRoar: false,
    /** A press asked for the roar, which is held until the change is made or refused. */
    roarAsked: false,
    /** When a beast last asked for its own shape back and was told to ask again, s of play. */
    backAsked: -Infinity,
    /** The form's capsule, waiting for the frame's sweep; and the ember it cost, given back if it finds no room. */
    pendingForm: null as CapsuleSize | null,
    roarPaid: 0,
    soulbind: makeSoulbindState(),
    prevSnare: false,
    /** When a press was last told that the squad is full, seconds of the play clock. */
    fullSaidAt: -Infinity,
    mirroredAt: 0,

    /** Where the blow found them that killed them: the body has come down since. */
    fellAt: null as Point | null,
    // Where it rises (place.ts; game/spawnPlacement.ts returnToSpawn takes the first three)
    spawn: { placed: { current: false }, probeWait: { current: 0 }, anchor: { current: null as Anchor | null } },
    resumeWait: 0, floorWait: 0,
    /** Seconds a load has waited for the scene of the mission about its spot, and those since that stands (missions/solid.ts). */
    scene: { waited: 0, stood: 0 },
    blindFollow: { left: 0, anchor: null as Anchor | null },
    stuckWatch: makeStuckWatch(),
    worldBuilt: false,

    // The view (view.ts, film.ts)
    kick: makeKick(),
    /** The beast's camera: how far it is drawn back, and which way the player looked as the roar began. */
    formCam: { active: false, t: 0, fwd: [0, 0, -1], phase: 'reveal', back: 0 } as TransformCam,
    /** How far out the beast's camera stands this frame, 0 in the player's own eyes to 1. */
    boom: 0,
    follow: new Follow(),
    /** The old shake's size as last seen: what it rose by is a new one. */
    quake: 0,
    /** On the player's own feet: the view behind the hero is for them. */
    afoot: false,
    faced: false,
  };
}
export type Self = ReturnType<typeof makeSelf>;

type Of<F extends ((...args: never[]) => unknown) | undefined> = ReturnType<NonNullable<F>>;

/** One frame, as the steps find it: each writes what the later ones ask. The same object every frame. */
export interface Frame {
  state: RootState;
  /** The frame's own seconds, capped; raw, for the clocks of game/worldClock.ts. */
  dt: number;
  raw: number;
  input: Readonly<Input>;
  /** Input is live: the gate is open, the player lives and nothing covers the game. */
  live: boolean;
  /** A moment is filmed (missions/shot.ts): what carries the player waits where it is, and goes on as it went once the film is over. */
  filmed: boolean;
  /** Seconds of the play clock: what the roar and the snare count in. */
  verbNow: number;
  body: PlayerBody;
  /** Where the body stands as the frame starts. */
  at: Point;
  asBeast: boolean;
  mounted: ReturnType<typeof rideLoco>;
  loco: ReturnType<typeof formLocomotion>;
  walkMult: number;
  speed: number;
  stance: ReturnType<typeof stanceFrame>;
  /** The body's own seconds: a hitstop and the pause hold it. */
  bodyDt: number;

  // footing.ts
  nowSec: number;
  aboard: Of<NonNullable<typeof GameMethods.ship>['footing']>;
  grounded: boolean;
  roomFace: number | null;
  waterFace: number | null;
  feetY: number;
  swimming: boolean;
  /** Whether this water is one to dive in, and whether they are under. */
  dives: boolean;
  diving: boolean;
  jumps: boolean;

  // stride.ts
  trip: ReturnType<typeof travelPlayer> | { on: true; vel: Point } | null;
  /** What is asked of the ground plane, metres a second: the walk first, and what else moves the body laid on it. */
  vx: number;
  vz: number;
}
