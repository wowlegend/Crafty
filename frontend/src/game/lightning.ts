// lightning.ts: a storm's lightning: when it strikes, how the flash looks, how late the thunder comes. Times are the world's, ms.
/** Never two strikes closer than this: flashes in a row are a danger to some eyes. */
const MIN_STRIKE_GAP_MS = 4000;
const STRIKE_SPREAD_MS = 14000;
/** The speed of sound, metres a ms. */
const SOUND_M_PER_MS = 0.343;
/** Up fast, down, one flicker on the way, and dark at the end, ms. */
export const FLASH_ATTACK_MS = 40;
export const FLASH_FLICKER_MS = 130;
export const FLASH_END_MS = 360;
const FLASH_PEAK = 1.6;
/** The bolt's own cold white, never the colour of the sky it lights. */
export const FLASH_COLOR = '#E6ECFF';
/** How much the flash adds to the sky's light: enough to lift the grass past the night's black. */
const FLASH_HEMI_GAIN = 1.9;

/** Ms to the next strike; Infinity under a clear sky. */
export function nextStrikeIn(rng: () => number, { storm }: { storm: boolean }): number {
  if (!storm) return Infinity;
  return MIN_STRIKE_GAP_MS + rng() * STRIKE_SPREAD_MS;
}

/** The flash, 0 to 1, `ms` after a strike. */
export function flashAt(ms: number): number {
  if (!(ms >= 0) || ms >= FLASH_END_MS) return 0;
  if (ms < FLASH_ATTACK_MS) return ms / FLASH_ATTACK_MS;
  const decay = 1 - (ms - FLASH_ATTACK_MS) / (FLASH_END_MS - FLASH_ATTACK_MS); // 1 -> 0, linear
  const flicker = ms >= FLASH_FLICKER_MS && ms < FLASH_FLICKER_MS + 50 ? 0.35 * Math.sin(((ms - FLASH_FLICKER_MS) / 50) * Math.PI) : 0;
  return Math.max(0, Math.min(1, decay * decay + flicker));
}

/** Its light, by the player's setting for such things. */
export function flashLight(ms: number, juiceIntensity = 1): number {
  return FLASH_PEAK * flashAt(ms) * Math.max(0, juiceIntensity);
}

interface Rgb { r: number; g: number; b: number }
/** This frame's sky light with the flash in it, written into `out`. It is added in its own colour: added to the light's strength it took the night sky's,
 *  and the ground stayed black under a white sky. The light from below keeps its own strength. */
export function hemiWithFlash<Light extends { color: Rgb; groundColor: Rgb; intensity: number }>(out: Light, sky: Rgb, ground: Rgb, intensity: number, flash: number, flashColor: Rgb): Light {
  const f = Math.max(0, flash) * FLASH_HEMI_GAIN;
  const total = intensity + f;
  if (!(f > 0) || !(total > 0)) {
    out.color.r = sky.r; out.color.g = sky.g; out.color.b = sky.b;
    out.groundColor.r = ground.r; out.groundColor.g = ground.g; out.groundColor.b = ground.b;
    out.intensity = intensity;
    return out;
  }
  out.color.r = (sky.r * intensity + flashColor.r * f) / total;
  out.color.g = (sky.g * intensity + flashColor.g * f) / total;
  out.color.b = (sky.b * intensity + flashColor.b * f) / total;
  const keep = intensity / total; // the ground bounce keeps its own light: the bolt lights from above
  out.groundColor.r = ground.r * keep; out.groundColor.g = ground.g * keep; out.groundColor.b = ground.b * keep;
  out.intensity = total;
  return out;
}

/** How long the thunder waits after the flash, for a strike `distanceM` away. */
export function thunderDelayMs(distanceM: number): number {
  return Math.max(0, distanceM) / SOUND_M_PER_MS;
}
