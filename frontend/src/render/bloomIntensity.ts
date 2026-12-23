import { MathUtils } from 'three';
import { useGameStore } from '../store/useGameStore.jsx';
import { isCaptureMode } from '../devtest/captureMode.ts';

// How bright the bloom is this frame, for both renderers' chains: render/BloomSpikeDriver.jsx writes it onto pmndrs' effect
// under WebGL, render/nodePostFx.jsx onto three's node under WebGPU, which must not carry pmndrs postprocessing with it.
export const BLOOM_BASE = 0.95;
const BLOOM_PEAK = 2.4;

/**
 * PURE. The bloom intensity for this frame from last frame's: the peak easing to the base across the spike's window
 * (seeded by triggerBloomSpike, ~80 ms), then settling back.
 */
export function stepBloomIntensity(current: number, remainingMs: number) {
  if (remainingMs > 0) return BLOOM_BASE + (BLOOM_PEAK - BLOOM_BASE) * Math.min(1, remainingMs / 80);
  if (current === BLOOM_BASE) return current;
  const next = MathUtils.lerp(current, BLOOM_BASE, 0.25);
  return Math.abs(next - BLOOM_BASE) < 0.01 ? BLOOM_BASE : next;
}

/** This frame's bloom intensity from the store's spike, never spiked in capture (no spells in capture states). Both
 *  renderers' bloom take it (render/nodePostFx.jsx under the WebGPU one). */
export function bloomIntensityNow(current: number) {
  if (isCaptureMode()) return BLOOM_BASE;
  const until = useGameStore.getState().bloomSpikeUntil || 0;
  return stepBloomIntensity(current, until - performance.now());
}
