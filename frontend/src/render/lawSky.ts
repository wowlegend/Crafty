// lawSky.ts: what the sky is under a law (world/law.ts): laid over the hour's own frame, after the country's air. A land without one has none of it.
import { Color } from 'three';
import { lawHere } from '../world/climate.ts';
import type { SkyFrame } from './mood.ts';
import { skyUniforms } from './skyDomeNodeMaterial.ts';

const PALE = new Color('#FFF3E2'), ICE = new Color('#CFE6FF');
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
  return m;
}
