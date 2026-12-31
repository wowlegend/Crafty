// heroLight.ts: the light on a hero, and on what they wear.
import type { Material, MeshStandardMaterial } from 'three';
import { skyLevel } from './skyLight.js';

export type Rimmed = MeshStandardMaterial & { userData: { rim: Record<'uFlash' | 'uRimOwn' | 'uRimStrength', { value: number }> } };
const EDGE = 0.3;
/** The light on a hero this frame. Their edge is lit more than any other body's: they are what the picture is about, and must stand out from dark grass. */
export function lightHero(material: Material | Material[]) {
  const m = material as Rimmed, sky = Math.min(1, skyLevel.value), dark = 1 - sky;
  // By day the edge takes the cloth's own colour; the darker it is, the more of it is the moon's, or the hero is a hole in the night.
  m.userData.rim.uRimOwn.value = 1 - dark * 0.8;
  m.userData.rim.uRimStrength.value = EDGE * Math.max(0.3, skyLevel.value) + dark * 1.1;
}
