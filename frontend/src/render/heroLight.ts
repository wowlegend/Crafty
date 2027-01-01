// heroLight.ts: the light on a hero, and on what they wear.
import type { Material, MeshStandardMaterial } from 'three';
import { changing } from '../game/beastMorph.ts';
import { wearLight } from './feedbackGrammar.ts';
import { skyLevel } from './skyLight.js';

export type Rimmed = MeshStandardMaterial & { userData: { rim: Record<'uFlash' | 'uRimOwn' | 'uRimStrength', { value: number }> } };
const EDGE = 0.3, turned = new WeakSet<Material>();
/** The light on a hero this frame. Their edge is lit more than any other body's: they are what the picture is about, and must stand out from dark grass.
 *  `own`: it is this player's, and turns to light with them. */
export function lightHero(material: Material | Material[], own = false) {
  const m = material as Rimmed, sky = Math.min(1, skyLevel.value), dark = 1 - sky;
  // By day the edge takes the cloth's own colour; the darker it is, the more of it is the moon's, or the hero is a hole in the night.
  m.userData.rim.uRimOwn.value = 1 - dark * 0.8;
  m.userData.rim.uRimStrength.value = EDGE * Math.max(0.3, skyLevel.value) + dark * 1.1;
  if (!own || (changing.light <= 0 && !turned.has(m))) return;
  // One who is turning into a beast turns to light first.
  if (changing.light > 0) turned.add(m); else turned.delete(m);
  const { uRimStrength, uRimOwn } = m.userData.rim, was = uRimStrength.value;
  wearLight(m, changing.colour, changing.light);
  uRimStrength.value = Math.max(was, uRimStrength.value); uRimOwn.value *= 1 - changing.light;
}
