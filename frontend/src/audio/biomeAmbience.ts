// biomeAmbience.ts: how the wind sounds over the ground the player stands on, and under water: a quiet layer beneath the music.
import { surfaceBlockUnderfoot } from '../world/climate.ts';

interface Ambience { cutoff: number; gain: number }

const PLAINS: Ambience = { cutoff: 900, gain: 0.050 }; // a soft low rustle
const LAND: Readonly<Record<number, Ambience>> = {
  5: { cutoff: 5200, gain: 0.075 }, // snow: a bright, airy howl
  4: { cutoff: 2600, gain: 0.060 }, // sand: a dry hiss
  3: { cutoff: 1400, gain: 0.045 }, // stone: a hollow draught
};
export const UNDERWATER: Ambience = { cutoff: 380, gain: 0.085 };

/** The wind bed's character for the player standing at a world position: the one sample SoundManager takes. */
export function ambienceAt(worldX: number, worldZ: number): Ambience {
  const { surfaceBlock, isWater } = surfaceBlockUnderfoot(worldX, worldZ);
  return isWater ? UNDERWATER : LAND[surfaceBlock] ?? PLAINS;
}
