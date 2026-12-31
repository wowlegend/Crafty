// lawSky.ts: what the sky is under a law (world/law.ts): laid over the hour's own frame, after the country's air. A land without one has none of it.
import { Color } from 'three';
import { lawHere } from '../world/climate.ts';
import type { SkyFrame } from './mood.ts';
import { lawLook } from './lawLook.ts';
import { nearMoon, setNearMoon } from './nearMoon.ts';
import { skyUniforms } from './skyDomeNodeMaterial.ts';

const PALE = new Color('#FFF3E2'), ICE = new Color('#CFE6FF'), SILVER = new Color('#D6E4FF'), ROSE = new Color('#FFD2E2');
const toward = (c: Color, to: Color, k: number) => { const y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, t = 0.2126 * to.r + 0.7152 * to.g + 0.0722 * to.b; c.r += ((to.r * y) / t - c.r) * k; c.g += ((to.g * y) / t - c.g) * k; c.b += ((to.b * y) / t - c.b) * k; };

export function lawSky(m: SkyFrame): SkyFrame {
  const winter = lawHere() === 'winter' ? 1 : 0;
  // THE LONG WINTER: a small white sun with a ring of ice round it, thin high light, everything a little paler.
  skyUniforms.ring.value = winter * m.daylight * (1 - m.storm);
  if (winter) {
    toward(m.keyColor, PALE, 0.45); toward(m.sunColor, PALE, 0.5);
    toward(m.skyHorizon, ICE, 0.35); toward(m.skyMid, ICE, 0.3); toward(m.fog, ICE, 0.35);
    m.skyMid.multiplyScalar(1.06); m.skyTop.lerp(m.skyMid, 0.16);
    m.grade.saturation -= 0.05;
  }
  // THE NEAR MOON: nights by its light, white and long-shadowed; days with a deep sky for it to stand in.
  const moon = lawHere() === 'moon';
  setNearMoon(moon ? 1 : 0, m.sunDir);
  if (moon) {
    const night = 1 - m.daylight, { x, y, z } = nearMoon.at.value;
    if (m.keyIsMoon) { m.keyDir[0] = x; m.keyDir[1] = y + 0.12; m.keyDir[2] = z; m.keyIntensity *= 1.75; toward(m.keyColor, SILVER, 0.6); }
    m.hemiIntensity *= 1 + 0.3 * night; m.ambientIntensity *= 1 + 0.2 * night;
    m.skyTop.multiplyScalar(1 - 0.32 * m.daylight); m.skyMid.multiplyScalar(1 - 0.14 * m.daylight);
  }
  // THE GREAT BLOOM: soft air with rose in it, low down most of all.
  const bloom = lawHere() === 'bloom';
  lawLook.bloom.value = bloom ? 1 : 0;
  if (bloom) {
    toward(m.skyHorizon, ROSE, 0.5); toward(m.fog, ROSE, 0.45); toward(m.skyMid, ROSE, 0.14); toward(m.ambient, ROSE, 0.25);
    m.skyHorizon.multiplyScalar(1.04);
  }
  return m;
}
