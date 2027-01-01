// lawSky.ts: what the sky is under a law (world/law.ts): laid over the hour's own frame, after the country's air. A land without one has none of it.
import { Color } from 'three';
import { lawHere } from '../world/climate.ts';
import type { SkyFrame } from './mood.ts';
import { lawLook } from './lawLook.ts';
import { nearMoon, setNearMoon } from './nearMoon.ts';
import { skyUniforms } from './skyDomeNodeMaterial.ts';
import { water } from './waterNodes.ts';

const PEARL = new Color('#FFE9DC'), PALE = new Color('#FFF3E2'), ICE = new Color('#CFE6FF'), SILVER = new Color('#D6E4FF'), ROSE = new Color('#FFD2E2'), LILAC = new Color('#A9B4FF'), SMOKE = new Color('#5A3230'), RUST = new Color('#B0523A'), FLAME = new Color('#FF8A3C'), COAL = new Color('#FF4A1E'), HAZED = new Color('#C8714E'), _c = new Color();
const SHALLOW = new Color('#7FF0E4'), BAY = new Color('#2BB3C9'), DEEP = new Color('#1B7FA6'), AQUA = new Color('#C6FFF2'), UNDER = new Color('#8FF3E2');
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
  setNearMoon(moon ? 1 : 0, m.sunDir, m.daylight < 0.85);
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
  // THE EMBER SKY: smoke from end to end, the sun a red coal in it, and the light of what still burns along the edge of the land.
  if (lawHere() === 'ember') {
    const d = m.daylight, dim = 0.3 + 0.7 * d;
    m.skyTop.lerp(_c.copy(SMOKE).multiplyScalar(dim * 0.5), 0.9); m.skyMid.lerp(_c.copy(RUST).multiplyScalar(dim * 0.6), 0.88); m.skyHorizon.lerp(_c.copy(FLAME).multiplyScalar(0.25 + 0.6 * d), 0.88);
    m.fog.lerp(_c.copy(HAZED).multiplyScalar(dim * 0.62), 0.85);
    toward(m.keyColor, FLAME, 0.62); toward(m.sunColor, COAL, 0.95); toward(m.hemiSky, HAZED, 0.7); toward(m.hemiGround, COAL, 0.6); toward(m.ambient, HAZED, 0.6);
    m.keyIntensity *= 0.8; m.stars *= 0.25;
  }
  // THE MIRROR LAND: no wind, and a sky deep enough to be worth seeing twice.
  const mirror = lawHere() === 'mirror';
  water.still.value = mirror ? 1 : 0;
  if (mirror) {
    const d = m.daylight;
    m.skyTop.multiplyScalar(1 - 0.22 * d); m.skyMid.multiplyScalar(1 - 0.08 * d); toward(m.skyHorizon, PEARL, 0.4 * d); toward(m.fog, PEARL, 0.4 * d);
    m.stars *= 1.5; m.grade.saturation += 0.06;
  }
  // THE NIGHT WITHOUT END: the sun's hour is never reached (mood.ts); the stars are near, and what grows gives the light (livingLight.ts).
  if (lawHere() === 'night') { m.stars *= 1.7; m.keyIntensity *= 0.62; m.grade.saturation += 0.08; }
  // THE GREAT WIND: a washed sky, deep over one's head and bright along the land.
  lawLook.gold.value = lawHere() === 'wind' ? 1 : 0;
  if (lawLook.gold.value) { const d = m.daylight; m.skyTop.multiplyScalar(1 - 0.18 * d); toward(m.skyHorizon, PALE, 0.35 * d); m.grade.saturation += 0.05; }
  // THE GREAT CAPS: a sky out of a picture book, rose along the land and violet over that.
  lawLook.caps.value = lawHere() === 'caps' ? 1 : 0;
  if (lawLook.caps.value) { const d = m.daylight; toward(m.skyHorizon, ROSE, 0.4 * d); toward(m.fog, ROSE, 0.35 * d); toward(m.skyMid, LILAC, 0.3 * d); m.grade.saturation += 0.04; }
  // THE SEA OVERHEAD: the light of a bay, turquoise under its bright face and blue as far as one sees; the sun is a shimmer on that face.
  lawLook.deep.value = lawHere() === 'deep' ? 1 : 0;
  if (lawLook.deep.value) {
    const d = m.daylight, lit = 0.09 + 0.91 * d;
    m.skyTop.copy(SHALLOW).multiplyScalar(lit); m.skyMid.copy(BAY).multiplyScalar(lit); m.skyHorizon.copy(DEEP).multiplyScalar(lit); m.fog.copy(DEEP).multiplyScalar(lit);
    toward(m.keyColor, UNDER, 0.8); toward(m.hemiSky, SHALLOW, 0.9); toward(m.hemiGround, BAY, 0.5); toward(m.ambient, BAY, 0.6); toward(m.sunColor, AQUA, 0.4);
    toward(m.glowColor, AQUA, 0.8); m.glowStrength *= 0.3; m.stars = 0; m.grade.saturation += 0.05;
  }
  return m;
}

const LOW = { near0: '#FF7A2E', near1: '#D9512A', near2: '#8A3A30', far1: '#A8442C', far2: '#5E2C2A', sunlit: '#FF9A5C', shade: '#6A3230' } as const, low = Object.fromEntries(Object.entries(LOW).map(([k, c]) => [k, new Color(c)])) as Record<keyof typeof LOW, Color>;
/** The sky's own bands and its clouds, which skyDriver.ts has just set for the hour. */
export function lawPalette(u: Readonly<Record<keyof typeof LOW, { value: Color }>>, daylight: number) {
  if (lawHere() === 'deep') {
    const lit = 0.09 + 0.91 * daylight;
    for (const [at, c] of [['near0', DEEP], ['near1', DEEP], ['near2', BAY], ['far1', DEEP], ['far2', BAY]] as const) u[at].value.copy(c).multiplyScalar(lit);
  }
  if (lawHere() !== 'ember') return;
  const lit = 0.16 + 0.84 * daylight;
  for (const k in low) { const at = k as keyof typeof LOW; u[at].value.lerp(_c.copy(low[at]).multiplyScalar(at === 'near0' ? 0.3 + 0.7 * daylight : lit), 0.9); }
}
