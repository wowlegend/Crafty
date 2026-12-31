// The air about the player, as a looping bed of filtered noise (SoundManager.tsx): each country's wind by the ground it blows over, the sea's
// out on the water, what is left of either under a roof, the draught of a cave, and the deep when the head is under. It lies some 20 dB under
// the music: heard when that rests, or is turned down.
import { lawHere, surfaceBlockUnderfoot } from '../world/climate.ts';
import { AIR_HZ, UNDER_WATER_HZ } from './masterBus.ts';
import type { Shelter } from './shelter.ts';

/** The middle of the band that is left of the noise, Hz, and how loud it is. A high band of the same noise is far louder to the ear than a low
 *  one: these are set by LUFS, about -44 on grass to -41 on snow and at sea. */
interface Ambience { cutoff: number; gain: number; label: string }

const LAND: Readonly<Record<number, Ambience>> = {
  5: { cutoff: 5200, gain: 0.038, label: 'snow' },   // bright, airy howl
  4: { cutoff: 2600, gain: 0.040, label: 'desert' },  // dry mid hiss
  3: { cutoff: 1400, gain: 0.056, label: 'stone' },   // hollow draft
  1: { cutoff: 900,  gain: 0.066, label: 'plains' },  // soft low rustle
  2: { cutoff: 900,  gain: 0.066, label: 'plains' },  // dirt -> same as plains
};
const SEA: Ambience = { cutoff: 1150, gain: 0.085, label: 'sea' };
const UNDERWATER: Ambience = { cutoff: 380, gain: 0.16, label: 'underwater' }; // muffled, enveloping
const CAVE: Ambience = { cutoff: 300, gain: 0.12, label: 'cave' };
/** So deep under the land that no wind comes. */
export const inCave = ({ deep }: Pick<Shelter, 'deep'>) => deep > 0.5;
/** What a roof takes of the wind, and how much lower it is through one. */
const ROOF_TAKES = 0.7, ROOF_LOWERS = 0.45;

/** Up to which pitch one hears, Hz: all of it in the air, little under water, and most in the sea that one breathes (world/law.ts). */
const BREATHED_HZ = 4200;
export const hears = (submerged: boolean) => (submerged ? UNDER_WATER_HZ : lawHere() === 'deep' ? BREATHED_HZ : AIR_HZ);

/** The bed for the player at a world position. `submerged`: their head is under water, whatever the column holds. */
export function ambienceAt(worldX: number, worldZ: number, submerged = false, over: Pick<Shelter, 'roof' | 'deep'> = { roof: 0, deep: 0 }): Ambience {
  if (submerged || lawHere() === 'deep') return UNDERWATER;
  if (inCave(over)) return CAVE;
  const { roof } = over;
  const { surfaceBlock, isWater } = surfaceBlockUnderfoot(worldX, worldZ), open = isWater ? SEA : LAND[surfaceBlock] ?? LAND[1];
  return roof > 0.05 ? { ...open, cutoff: open.cutoff * (1 - ROOF_LOWERS * roof), gain: open.gain * (1 - ROOF_TAKES * roof) } : open;
}

/** How hard it blows at `seconds`, about 1: slow gusts that never come round the same, and more of them with the weather, 0 to 1. */
export const gustAt = (seconds: number, weather: number) =>
  (1 + 0.6 * weather) * (1 + (0.22 + 0.12 * weather) * (Math.sin(seconds * 0.31) + 0.7 * Math.sin(seconds * 0.83 + 1.3) + 0.4 * Math.sin(seconds * 1.71 + 4)));
