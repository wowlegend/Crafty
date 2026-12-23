// Where render/webgpuRenderer.js puts the sky's node light (render/skyLightNode.ts), so three's node build stays out of
// the boot chunk. Under the WebGL renderer the slot is empty and a hemisphere light stays three's own.
import type { HemisphereLight } from 'three';

let install: ((light: HemisphereLight) => void) | null = null;
export function setSkyLightInstaller(fn: (light: HemisphereLight) => void) { install = fn; }
/** Make `light` the sky's: its colours stay the hour's, its shape the sky's own. True when the renderer has one. */
export function asSkyLight(light: HemisphereLight | null | undefined): boolean {
  if (!light || !install) return false;
  install(light);
  return true;
}
