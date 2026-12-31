// The cloud layer's shape and motion, as plain numbers: read by the node shaders that march it (cloudMapNode.ts), by the
// shadow it casts (landNodes.ts) and by the driver that moves it. No three import, so the boot chunk may hold it.
import { WIND_DIR, wind } from './wind.ts';

/** Height of the flat cloud bases and the depth of a full tower above them, metres. */
export const CLOUD_BASE = 760;
export const CLOUD_THICK = 1900;
/** The sky curves down with distance (metres of radius), so far clouds sink to the horizon instead of hanging over it. */
export const SKY_RADIUS = 420000;
/** The field of clouds repeats after this many metres; the two noises repeat a whole number of times inside it. */
export const FIELD_PERIOD = 16384;
/** How fast the field drifts at strength 1, m/s. */
const CLOUD_SPEED = 26;

/** Live values, written once a frame by the sky driver and read by the uniforms of every shader that draws clouds. */
export const cloudLive = {
  x: 0, z: 0, // how far the wind has carried the field
  boil: 0, // how far the billows have risen, metres
  cover: 0, // grows (+) or shrinks (-) every cloud
  deck: 0, // 0 separate clouds .. 1 a closed grey layer
  gap: 0, // how far a storm's deck lets the sun through in places (stormBreak.ts)
  shade: 1, // how much of the shadow they cast (0 where the sky draws no cloud)
};

/** One frame of drift. The field wraps at its period, so its coordinates stay small enough for a 32-bit float. */
export function advanceClouds(delta: number) {
  const v = CLOUD_SPEED * (0.35 + wind.strength) * delta;
  cloudLive.x = (cloudLive.x + WIND_DIR[0] * v) % FIELD_PERIOD;
  cloudLive.z = (cloudLive.z + WIND_DIR[1] * v) % FIELD_PERIOD;
  cloudLive.boil = (cloudLive.boil + 2.2 * delta) % FIELD_PERIOD;
}
