import { MathUtils } from 'three';
import { useGameStore } from '../store/useGameStore.jsx';

// How bright the bloom is this frame (render/nodePostFx.tsx).
export const BLOOM_BASE = 0.45;
const BLOOM_PEAK = 2.4;
/** And for whoever chose Reduced Motion: a glow, and no flash of the whole picture. */
const CALM_PEAK = 0.9;

/**
 * PURE. The bloom intensity for this frame from last frame's: the peak easing to the base across the spike's window
 * (seeded by triggerBloomSpike, ~80 ms), then settling back.
 */
export function stepBloomIntensity(current: number, remainingMs: number, peak = BLOOM_PEAK) {
  if (remainingMs > 0) return BLOOM_BASE + (peak - BLOOM_BASE) * Math.min(1, remainingMs / 80);
  if (current === BLOOM_BASE) return current;
  const next = MathUtils.lerp(current, BLOOM_BASE, 0.25);
  return Math.abs(next - BLOOM_BASE) < 0.01 ? BLOOM_BASE : next;
}

/** This frame's bloom intensity from the store's spike. Both renderers' bloom take it (render/nodePostFx.jsx under the
 *  WebGPU one). */
export function bloomIntensityNow(current: number) {
  const { bloomSpikeUntil, reducedMotion } = useGameStore.getState();
  return stepBloomIntensity(current, (bloomSpikeUntil || 0) - performance.now(), reducedMotion ? CALM_PEAK : BLOOM_PEAK);
}
