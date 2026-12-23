import { useContext } from 'react';
import { useFrame } from '@react-three/fiber';
import { EffectComposerContext } from '@react-three/postprocessing';
import { BloomEffect } from 'postprocessing';
import { bloomIntensityNow } from './bloomIntensity.js';
import { liveEffect } from './liveEffect.js';

// BloomSpikeDriver -- S1-D-M1 transient bloom-spike on spell impact, driven off the store's
// bloomSpikeUntil; eases the LIVE BloomEffect intensity peak->base, and CLAMPS it back to BLOOM_BASE
// every frame (so the <Bloom intensity> JSX prop alone is a no-op — the rendered base is set HERE).
// Capture-safe: never spikes in capture (deterministic baseline). Extracted VERBATIM from GameScene.jsx
// (v6 de-monolith A2.3); behavior unchanged. The live BloomEffect is reached via the composer context
// (ref-on-<Bloom> crashes the tree in @react-three/postprocessing@3.0.4 — circular-JSON on reconcile).

export const BloomSpikeDriver = () => {
  const ctx = useContext(EffectComposerContext);
  useFrame(() => {
    const fx = liveEffect(ctx?.composer, BloomEffect);
    if (!fx) return;
    const next = bloomIntensityNow(fx.intensity);
    if (fx.intensity !== next) fx.intensity = next;
  });
  return null;
};
