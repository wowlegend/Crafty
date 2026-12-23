// shadowReset.js — a shadow that follows its tier (plan docs/superpowers/plans/2026-09-23-crafty-perf-heat-ipad.md,
// Task 5). three r172 allocates a light's shadow render target, and updates its shadow camera's projection, ONLY when
// `shadow.map === null` (WebGLShadowMap.render) — but it takes the per-frame VIEWPORT from the current `mapSize`. So a
// quality-tier change (PerformanceMonitor steps an iPad low -> med -> high: map 512 -> 1024 -> 2048, extent +-40 ->
// +-72) left the old 512 target rendered through a 2048 viewport over a stale frustum: shadows cut, shifted and
// scaled — Kevin's "visuals very buggy" on iPad is the prime suspect. Dropping the map makes three build a new one at
// the new size on its next shadow render; the projection is refreshed here because pierced shadow-camera-* props
// never refresh it.

import type { DirectionalLightShadow, WebGLRenderer } from 'three';

/** Drop `shadow`'s render target under the WebGL renderer (three re-allocates it at the current mapSize), refresh its
 *  projection, and ask for a render: the shadow renders on demand now (render/shadowSchedule.js), so a dropped map would otherwise stay empty
 *  until the next scheduled render. */
export function resetShadowForConfig(shadow: DirectionalLightShadow | null | undefined, renderer: Pick<WebGLRenderer, 'isWebGPURenderer'> | null = null) {
  if (!shadow) return false;
  const had = !!shadow.map;
  // three's WebGPU renderer (`?renderer=webgpu`) keeps the target on the light's ShadowNode and sizes it from mapSize at
  // every shadow render (ShadowNode.renderShadow, three 0.187), so it has no stale target to drop; dropping it would
  // free the node's own target and leave `shadow.map` null while the node keeps drawing into it.
  if (shadow.map && !renderer?.isWebGPURenderer) {
    shadow.map.dispose();
    shadow.map = null;
  }
  shadow.camera?.updateProjectionMatrix?.();
  shadow.needsUpdate = true;
  return had;
}
