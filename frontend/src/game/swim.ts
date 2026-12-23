// swim.ts — a body in deep water, pure: it floats with its head out, never sinks past that on its own, and rides the
// water's face wherever the water goes. The Player loop asks it once a frame, in place of gravity, wherever something
// says where the water's face is: a mission in its own rooms, world/openWater.ts in the sea and the rivers.

/** How far the feet hang under the water's face when the body floats, metres: the eye stands about three quarters of a metre over it,
 *  and a ledge level with the water is one step up (the controller's own step is 1.05). */
export const FLOAT_DEPTH = 0.8;
/** Shallower than this the feet are wading, and the ground and gravity have the body. */
const WADE_DEPTH = 0.55;
/** A swimmer is let go only here: the back of a wave drops away faster than a body does. */
const LET_GO = 0.15;
const RISE_MPS = 7;
const SINK_MPS = 5;
/** How fast the water takes hold of a fall, per second; and of a body that floats, which goes where its face goes. */
const GRIP = 7, FLOATS = 22;
/** The fastest a wave carries a swimmer up or down, m/s. */
const WAVE_MPS = 5;
export const SWIM_SPEED = 0.6;
const HOP_MPS = 7.4;
/** Deeper than this the eye is under too, and in open water the body goes where the player looks. */
const UNDER_DEPTH = FLOAT_DEPTH + 0.7;
/** Swimming forward at the face with the gaze this far below level (its sine; 27 degrees) is a dive. */
const DIVE_GAZE = -0.45;
const STROKE_MPS = 5.5;
/** What the water lifts a diver by, m/s, while they swim, and what it carries them up at when they stop. */
const LIFT_MPS = 0.8;
const DRIFT_MPS = 2.6;

/** Whether a body whose feet are at `feetY` is held by water whose face is at `face`; standing in it up to the waist is not. `was`: it swam just now. */
export function isSwimming(feetY: number, face: number, grounded: boolean, was = false): boolean {
  if (!Number.isFinite(face)) return false;
  const depth = face - feetY;
  return grounded ? depth > FLOAT_DEPTH + 0.05 : depth > (was ? LET_GO : WADE_DEPTH);
}

/**
 * The body's next vertical speed in the water. A jump pressed at the face is a hop, high enough to climb a ledge a step
 * above it. `wave`: how fast the face over it goes up, m/s, as a wave passes or as it swims across one.
 */
export function swimVelocity(vy: number, feetY: number, face: number, jump: boolean, dt: number, wave = 0): number {
  const depth = face - feetY;
  if (jump && depth < FLOAT_DEPTH + 0.35) return HOP_MPS;
  const off = depth - FLOAT_DEPTH;
  const want = Math.max(-SINK_MPS, Math.min(RISE_MPS, off * 6)) + Math.max(-WAVE_MPS, Math.min(WAVE_MPS, wave));
  return want + (vy - want) * Math.exp(-(Math.abs(off) < 0.45 && Math.abs(vy) < 6 ? FLOATS : GRIP) * dt);
}

/** Whether a swimmer whose feet are at `feetY` is a diver: under the face, head and all. */
export const isDiving = (feetY: number, face: number): boolean => face - feetY > UNDER_DEPTH;
/** Whether the player means to go under, or to stay there: `was` until they are at the face again. */
export const divesNow = (was: boolean, feetY: number, face: number, gaze: number): boolean => gaze <= DIVE_GAZE || (was && isDiving(feetY, face));

/**
 * The same in open water, which can be dived: `gaze` is the sine of the look above level while the player swims forward,
 * 0 while they do not. Looking down takes them under, where they go the way they look; when they stop, or hold jump, the
 * water brings them up. `dives`: they went under by looking down. A wave that breaks over a head is no dive, and nor is a fall into the sea.
 */
export function openWaterVelocity(vy: number, feetY: number, face: number, jump: boolean, gaze: number, dt: number, wave = 0, dives = true): number {
  if (!(dives && isDiving(feetY, face)) && gaze > DIVE_GAZE) return swimVelocity(vy, feetY, face, jump, dt, wave);
  const want = jump ? STROKE_MPS : gaze === 0 ? DRIFT_MPS : gaze * STROKE_MPS + LIFT_MPS;
  return want + (vy - want) * Math.exp(-GRIP * dt);
}
