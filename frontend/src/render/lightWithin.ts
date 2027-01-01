// lightWithin.ts: how hurt one of the night's is can be read off its body: it cracks, and the light it stole shines out. A blow makes it blaze, and near its end it beats.
import * as THREE from 'three';
import type { Ally, Mob } from '../ecs/entity.ts';

/** What shines out of each kind, as light. Who is not here is no thief of it, and shows no crack. */
const WITHIN: Readonly<Record<string, THREE.Color | undefined>> = {
  zombie: new THREE.Color(0.12, 1, 0.62), skeleton: new THREE.Color(1, 0.36, 0.05), emberhusk: new THREE.Color(1, 0.36, 0.05), moss_brute: new THREE.Color(0.2, 0.85, 1),
  spider: new THREE.Color(1, 0.12, 0.08), skitterling: new THREE.Color(0.55, 0.25, 1), duskhound: new THREE.Color(0.5, 0.2, 1),
};
/** What is left of its health when the first crack shows. */
const FIRST = 0.8;
/** How long a blow's blaze takes to die down by two thirds, ms. */
const COOLS_MS = 170;

/** What a body shows of it: how far it is broken, 0 to 1, and its light. */
export interface Within { hurt: number; light: THREE.Color }

/** Into `out`; `now` on the wall's clock, which blows are stamped on. */
export function lightWithin(entity: Mob | Ally, now: number, juice: number, out: Within) {
  const light = WITHIN[entity.type], left = entity.health / entity.maxHealth;
  out.hurt = !light || entity.passive || entity.isAlly || entity.isCompanion || !(left < FIRST) ? 0 : Math.min(1, 1 - Math.max(0, left) / FIRST);
  if (!out.hurt) return;
  const since = entity.lastHit ? now - entity.lastHit : Infinity, beat = left < 0.3 ? 0.5 + 0.5 * Math.sin(now / 130) ** 2 : 0.8;
  out.light.copy(light!).multiplyScalar((1.3 + out.hurt * 1.3) * beat + 4 * juice * Math.exp(-Math.max(0, since) / COOLS_MS));
}
