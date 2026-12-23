// postChain.jsx — the WebGL renderer's post chain, on pmndrs postprocessing. A chunk of its own, fetched only where WebGL draws
// (ui/lazyScene.js, before the Canvas mounts): under WebGPU the frame goes through render/nodePostFx.jsx.
import React, { useEffect } from 'react';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Mesh } from 'three';
import { EffectComposer, Vignette, SMAA, HueSaturation, BrightnessContrast, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { BLOOM_THRESHOLD } from './hdrGain.ts';
import { MoodGradeDriver } from './MoodGradeDriver.ts';
import { BloomSpikeDriver } from './BloomSpikeDriver.ts';
import { viewmodelPass } from './viewmodelPass.js';
import { setPostFx } from './postFxSlot.tsx';
import { SUN_SHAFTS } from './sunShafts.ts';
import { Bloom, GodRays, PostTierDriver, ComposerPixelRatioSync } from './postFx.jsx';

// THE POST-PROCESSING CHAIN, BUILT ONCE (plan 2026-09-23-crafty-perf-heat-ipad, Task 2). @react-three/postprocessing
// rebuilds every EffectPass whenever its <EffectComposer>'s children re-render — its pass-building layout effect
// depends on `children` — and removePass/addPass delete and re-create the composer's depth textures and depth
// render target. Inline in GameScene it re-rendered on every mana tick (1 s while regenerating): GPU allocations
// every second of idle play, the heat Kevin measured on an M3 Max. Memoised on the things the
// chain actually reads, it rebuilds only when the sun mesh changes or a tier first needs GodRays.
//
// BUILT ONCE, TOGGLED IN PLACE (2026-10-27, plan 2026-10-27-crafty-steady-cool item c). GodRays and Bloom here are
// render/postFx.jsx's components, not the package's: each builds its effect once per mount and disposes it on unmount
// (the package's GodRays built a new effect on every render and never disposed one — a leak per sunrise and per tier
// step). GodRays mounts the first time a tier needs it (`withGodRays` is sticky) and then stays;
// <PostTierDriver> applies the tier and the horizon to the live instances. So the props here no longer include the tier
// or the horizon flag, and a tier step or a horizon flip re-renders no composer child.
// No screen-space ambient occlusion: on an M3 Max, N8AO cost about 15% of the GPU's frame at its low busy level and
// about 31% at its high one, for contact shading the mesher's vertex AO already gives every block corner (DECISIONS
// 2026-10-28 item 29).
export const PostFX = React.memo(function PostFX({ sunMesh, withGodRays }: { sunMesh: Mesh | null; withGodRays: boolean }) {
  // WebGL builds what it meets as it draws it: there is nothing to wait for (render/nodePostFx.tsx warm).
  useEffect(() => { useGameStore.setState({ worldDrawn: true }); }, []);
  return (
    <EffectComposer multisampling={0}>
      {/* The first-person hands, drawn over the world before any effect, so they take the grade, SMAA, tone mapping
          and bloom like the world (render/viewmodelPass.js ViewmodelPass; the composer adds a Pass child as a pass, in
          order). A process-lifetime singleton, hence dispose={null}. */}
      <primitive object={viewmodelPass()} dispose={null} />
      {/* HORIZON GATE (2026-09-22, with the sun arc). GodRays is a screen-space effect whose light
          source is the sun BILLBOARD, and three.js#18446 records the official godrays example
          flipping its shaft downwards when "the signs of the sun's screen space position vector
          components change" — which an arcing sun crosses at every dawn and dusk by construction.
          Casting sun shafts at night is also just wrong. The gate now lives in render/postFx.jsx
          applyPostTier: below the horizon the effect is GATED (its render work skipped, its blend
          opacity 0) rather than unmounted, because each unmount leaked the effect and rebuilt the chain.
          Samples per tier (q.godRaySamples) are applied by the driver too. */}
      {withGodRays && sunMesh && (
        <GodRays sun={sunMesh} {...SUN_SHAFTS} blur />
      )}
      {/* S1-D-M3 MAGIC-HOUR COLOUR SCRIPT: these two effects are now driven PER-MOOD
          by <MoodGradeDriver> (saturation/brightness/contrast lerped on mood — knobs
          in mood.js MOOD_GRADE). The props here are the EXPLORE-grade initial values
          so the first frame already reads warm before the driver resolves the live
          effect instances. Capture-safe (mood snapped in capture). */}
      <HueSaturation saturation={0.30} />
      <BrightnessContrast brightness={0.09} contrast={0.06} />
      {/* The tier's mipmapBlur (low false, med/high true) is the driver's: as a prop it rebuilt Bloom on every
          low<->med step while BloomSpikeDriver kept driving the old one (refute F8). */}
      <Bloom
        intensity={0.95}
        luminanceThreshold={BLOOM_THRESHOLD}
        luminanceSmoothing={0.25}
      />
      <SMAA />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Vignette eskil={false} offset={0.45} darkness={0.35} />
      <BloomSpikeDriver />
      <MoodGradeDriver />
      <PostTierDriver />
      {/* The package resizes the composer on a CSS size change only; this follows a pixel-ratio change (render/postFx.jsx). */}
      <ComposerPixelRatioSync />
    </EffectComposer>
  );
});

setPostFx(PostFX);
