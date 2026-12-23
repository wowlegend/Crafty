import React, { Suspense, useMemo, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { NeutralToneMapping } from 'three';
import { useGameStore } from './store/useGameStore';
import { Preload, PerformanceMonitor } from '@react-three/drei';
import { PointerLook } from './render/PointerLook';
import { SpatialAudioController } from './render/SpatialAudioController';
import { LightningDriver } from './render/LightningDriver.jsx';
import { Physics } from '@react-three/rapier';
import { EffectComposer, Vignette, SMAA, HueSaturation, BrightnessContrast, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { TIERS, readDeviceSignals } from './render/quality';
import { CASCADE_SPLITS } from './render/sunCascades.js';
import { BLOOM_THRESHOLD } from './render/hdrGain.js';
import { useWindowFocused } from './render/useWindowFocused.js';
import { Atmosphere } from './render/Atmosphere.jsx';
import { Ocean } from './render/Ocean.jsx';
import { FarFieldSlot } from './world/FarFieldSlot.jsx';
import { LightMotes } from './render/LightMotes.jsx';
import { Sun } from './render/Sun';
import { MoodGradeDriver } from './render/MoodGradeDriver';
import { BloomSpikeDriver } from './render/BloomSpikeDriver';
import { Player } from './Components';
import { PositionTracker } from './systems/PositionTracker';
import { BootSettle } from './systems/BootSettle.jsx';
import { MinecraftWorld } from './world/Terrain';
import { EnhancedMagicSystem } from './EnhancedMagicSystem';
import { ArmsSlot } from './arms/ArmsSlot.jsx';
import { NPCSystem } from './SimplifiedNPCSystem';
import { Nametags } from './render/Nametags';
// The dragon is its own chunk, mounted only while a fight is on (render/dragonLoader.js).
import { LazyDragon, dragonMounted } from './render/dragonLoader.js';
import { GPUSparkSystem } from './world/GPUSparkSystem';
import { isPerfProbe } from './devtest/perfProbe';
import { PROBE_DPR } from './devtest/perfScenarios';
import { e2eDpr } from './devtest/e2eDpr.js';
import { PerfProbeSystem } from './devtest/PerfProbeSystem';
import { CaptureClockTicker } from './devtest/CaptureClockTicker.jsx';
import { WorldClockTicker } from './systems/WorldClockTicker.jsx';
import { FrameCap, governorBounds } from './render/FrameCap.jsx';
import { FrameStats, PanelBoundary } from './ui/panels/lazyPanels.js';
import { watchContextLoss, watchDeviceLoss, trackRenderer, trackedRenderer } from './render/glDiagnostics.js';
import { WEBGPU } from './render/rendererBackend.js';
import { configureCreatedRenderer } from './render/createdRenderer.js';
import { NodePostFxSlot } from './render/postFxSlot.jsx';
import { paceFor, TITLE_IDLE_MS } from './render/canvasPace.js';
import { useIdle } from './render/useIdle.ts';
import { usePixelBudgetDpr, upscaledDpr, CAPTURE_DPR_CAP } from './render/pixelBudget.js';
import { ComposerPixelRatioSync, PostTierDriver, GodRays, Bloom } from './render/postFx.jsx';
import { SUN_SHAFTS } from './render/sunShafts.js';
import { getViewmodel } from './render/viewmodel.js';
import { createGovernor, governorDecline, governorIncline, governorSamples, governorWarm, renderDistanceFor } from './render/tierGovernor.js';
import { registerTestHook } from './devtest/testBridge.js';
import { holdLean } from './devtest/leanScene.js';
import { activeTerrainMaterial } from './world/terrainMaterial.js';
import { sharedVoxelTextures, fitFilteringToRenderer } from './world/proceduralTextures.js';
import { FrameStall } from './devtest/FrameStall.jsx';
import { PointLightPool } from './render/lightPool.jsx';
import { LanternLights } from './render/LanternLights.jsx';
import { useSquadPersistence } from './world/useSquadPersistence.js';
import { onContextLost, onContextRestored } from './game/contextRecovery.js';
import { inSession } from './net/role.js';

// Rain and the element zones wait for the world, as the arms' pictures do.
const ElementZoneRenderSystem = React.lazy(() => import('./world/ElementZoneRenderSystem.jsx').then((m) => ({ default: m.ElementZoneRenderSystem })));
const WeatherSystem = React.lazy(() => import('./render/WeatherSystem.jsx').then((m) => ({ default: m.WeatherSystem })));
const CoopScene = React.lazy(() => import('./net/ui/CoopScene.jsx').then((m) => ({ default: m.CoopScene })));

// Bright sun disc in the sky — the GodRays light source. Follows the camera at a
// fixed mood-driven direction (reads as infinitely far) and tints with the mood sun colour.
// Sun extracted -> src/render/Sun.jsx (v6 de-monolith A2.1).

// S1-D-M1: Transient bloom-spike on spell impact. Reads `bloomSpikeUntil` from the store
// and drives the Bloom effect's `intensity` (a live setter on the BloomEffect instance,
// reached via the wrapEffect ref) up to a brief peak, then eases it back to the baseline.
// Capture-safe: in capture mode it does nothing and leaves intensity at the baseline so
// the visual-regression frame is byte-stable. Cheap transient ref read — no React state.
//
// IMPORTANT (version gotcha): attaching a React `ref` to <Bloom> in
// @react-three/postprocessing@3.0.4 crashes the canvas tree ("Converting circular
// structure to JSON" — the effect's Textures get serialized on reconciliation). So we do
// NOT ref the component. Instead we reach the live BloomEffect through the composer
// context (`composer.passes[].effects`) — a one-time lookup cached on first frame.
// W2-T1 fix: the warm magic-hour grade bumped <Bloom intensity> 0.8->0.95, but the
// BloomSpikeDriver clamps the LIVE BloomEffect back to BLOOM_BASE every frame (both in
// capture and in live play, once the spike window has elapsed). So the JSX prop alone
// was a dead no-op — the rendered base must be set HERE. Raised 0.8->0.95 to make the
// intended glowier base real (matches the <Bloom intensity={0.95}> prop below).
// BLOOM_BASE/PEAK moved with BloomSpikeDriver -> src/render/BloomSpikeDriver.jsx (v6 de-monolith A2.3).
// per-frame scratch (_audioDir/_rayStart/_weatherDummy) hoisted -> src/render/_sceneScratch.js (v6 de-monolith A2.0).
// BloomSpikeDriver extracted -> src/render/BloomSpikeDriver.jsx (v6 de-monolith A2.3).

// S1-D-M3: THE MAGIC-HOUR COLOUR SCRIPT driver. Replaces the old STATIC global grade
// (HueSaturation 0.22 + BrightnessContrast 0.04/0.08) with a per-mood grade lerped on the
// continuous `mood` (saturation/brightness/contrast live in mood.js MOOD_GRADE — the
// tuning knobs). It reaches the live HueSaturationEffect + BrightnessContrastEffect through
// the composer context (same one-time lookup as BloomSpikeDriver; ref-on-effect crashes in
// this pkg version), then writes their uniforms each frame from sampleMood(moodRef).
// Capture-safe: mood is SNAPPED in capture, so the grade is byte-stable. Cheap ref read —
// no React state. NOTE: <HueSaturation>/<BrightnessContrast> below keep their explore-grade
// initial props so the very first frame (before this driver resolves) already reads warm.
// MoodGradeDriver extracted -> src/render/MoodGradeDriver.jsx (v6 de-monolith A2.2).

// Step 2: Spatial Audio Controller — bridges SoundProvider buffers to THREE.PositionalAudio with custom cavern reverb
// SpatialAudioController extracted -> src/render/SpatialAudioController.jsx (v6 de-monolith A2.6).


// Desktop mouse-look: attach our own pointer-lock look handler to the live R3F camera (replaces drei's
// pointer-lock controls). Suppressed in capture mode (the harness pins the camera). Renders nothing.
// PointerLook extracted -> src/render/PointerLook.jsx (v6 de-monolith A2.4).

// THE POST-PROCESSING CHAIN, BUILT ONCE (plan 2026-09-23-crafty-perf-heat-ipad, Task 2). @react-three/postprocessing
// rebuilds every EffectPass whenever its <EffectComposer>'s children re-render — its pass-building layout effect
// depends on `children` — and removePass/addPass delete and re-create the composer's depth textures and depth
// render target. Inline in GameScene it re-rendered on every mana tick (1 s while regenerating): GPU allocations
// every second of idle play, the heat Kevin measured on an M3 Max. Memoised on the things the
// chain actually reads, it rebuilds only when the sun mesh changes or a tier first needs GodRays.
// (Defined here, not in its own file: the effect-chain gates read this file.)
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
export const PostFX = React.memo(function PostFX({ sunMesh, withGodRays }) {
  return (
    <EffectComposer multisampling={0}>
      {/* The first-person hands, drawn over the world before any effect, so they take the grade, SMAA, tone mapping
          and bloom like the world (render/viewmodel.js ViewmodelPass; the composer adds a Pass child as a pass, in
          order). A process-lifetime singleton, hence dispose={null}. */}
      <primitive object={getViewmodel().pass} dispose={null} />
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

// The renderer's construction options. Built once: R3F reads `gl` only when it creates the renderer.
const GL_OPTIONS = {
  antialias: false, // Post-processing handles AA
  alpha: false,
  depth: true,
  stencil: false,
  powerPreference: 'high-performance',
};

/** False until `value` is first true, then true for the life of the component (React's derived-state pattern). */
function useLatch(value) {
  const [latched, setLatched] = useState(!!value);
  if (value && !latched) setLatched(true);
  return latched || !!value;
}

export const GameScene = React.memo(function GameSceneRender({
  isWorldBuilt,
  bossActive,
  bossPositionRef,
  bossPhase,
  bossHealth,
  bossTier,
  showStats
}) {
  const canvasRef = useRef(null); // the WebGL canvas (set in onCreated) — the element we pointer-lock
  // Dev capture mode: freeze the physics simulation so the scene is byte-stable.
  // Always false in normal gameplay -> Physics runs exactly as before.
  const isCaptureMode = useGameStore(state => state.isCaptureMode);
  // Studio-card captures (character/boss/spell-cast close-ups) suppress the explore-scene
  // motes so the warm cloud doesn't drift across the framed hero. Always false in gameplay
  // (a mount toggle that flips only during capture setup, never in the hot loop).
  const withFriends = useGameStore((s) => s.withFriends);
  const captureStudio = useGameStore((s) => s.captureStudio);
  const qualityTier = useGameStore((s) => s.qualityTier);
  const dragonDying = useGameStore((s) => s.dragonDying);
  // (sunAboveHorizon is no longer subscribed here: it used to re-render this scene to mount/unmount the GodRays pass at
  // every dawn and dusk. render/postFx.jsx PostTierDriver now reads it transiently and gates the built-once effect.)
  const frameCap = useGameStore((s) => s.frameCap);
  // Written only by MenuSystem (its titleMenuVisible): the opaque title screen covers this canvas.
  const titleCovering = useGameStore((s) => s.titleCovering);
  const titleIdle = useIdle(titleCovering, TITLE_IDLE_MS);
  // How often this canvas draws — render/canvasPace.js, the one decision (the harnesses step or time their own frames).
  // A panel's scrim (MenuSystem publishes it) paces the canvas to 30; an unfocused desktop window to 10 (item g).
  const panelCovering = useGameStore((s) => s.panelCovering);
  const [finePointer] = useState(() => !readDeviceSignals().coarsePointer);
  const focused = useWindowFocused({ finePointer });
  const pace = paceFor({ frameCap, titleCovering, titleIdle, panelCovering, unfocused: !focused && !inSession(), harness: isCaptureMode || isPerfProbe() });
  // The PLAYER's frame cap in force, for the Show Stats readout (render/FrameStats.jsx): the setting, unless a harness
  // steps its own frames. Not `pace.loop`: behind the title, a panel or an unfocused window that is the reduced pace,
  // which the readout's own drawn-frame count already shows, and the cap line names the setting that play will run at.
  const capActive = frameCap > 0 && !isCaptureMode && !isPerfProbe();
  const q = TIERS[qualityTier] || TIERS.low;
  const budgetDpr = usePixelBudgetDpr(qualityTier);
  // Where WebGPU itself draws, three's TAAU rebuilds the frame (render/nodePostFx.jsx): the canvas draws up to UPSCALE
  // times sharper than the budget, and the world is still shaded at the budget's pixels. Known once the renderer is made.
  const [upscaling, setUpscaling] = useState(false);
  const liveDpr = upscaling && typeof window !== 'undefined' ? upscaledDpr(budgetDpr, window.devicePixelRatio) : budgetDpr;
  // On a coarse pointer the render distance is pinned to the boot tier (render/tierGovernor.js renderDistanceFor).
  const renderDistancePin = useGameStore((s) => s.renderDistancePin);
  const renderDistance = renderDistanceFor(qualityTier, renderDistancePin);
  // THE TIER GOVERNOR (render/tierGovernor.js): one per canvas, for the session. The one path from a PerformanceMonitor
  // decision (or the DEV signal hook below) to the store.
  const governor = useRef(null);
  if (!governor.current) governor.current = createGovernor();
  const governorStep = useRef((kind, monitor) => {
    // A monitor's first window is warm-up (render/tierGovernor.js governorWarm). The DEV signal hook passes no monitor.
    if (monitor && !governorWarm(monitor.index)) return null;
    const st = useGameStore.getState();
    const now = performance.now();
    const next = kind === 'decline'
      ? governorDecline(governor.current, st.qualityTier, now)
      : governorIncline(governor.current, st.qualityTier, now);
    if (next) st.setQualityTier(next);
    return next;
  }).current;
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // DEV-only: the governor e2e drives the same step PerformanceMonitor drives, and reads the governor's memory.
    registerTestHook('governorSignal', (kind) => governorStep(kind));
    registerTestHook('readGovernor', () => ({ ...governor.current, blockedUntil: { ...governor.current.blockedUntil } }));
  }, [governorStep]);
  useSquadPersistence();
  // Sticky: GodRays mounts the first time any tier asks for it and stays mounted (toggled in place).
  const withGodRays = useLatch(q.godRays);
  const [sunMesh, setSunMesh] = useState(null);

  useEffect(() => {
    // Lock the CANVAS directly (a transient-activation-gated browser call; every caller is inside a real
    // click/key gesture). Our own attachPointerLook (lenient gate) then drives the camera while locked.
    useGameStore.setState({
      requestPointerLock: () => {
        // requestPointerLock reports a DENIAL by rejecting its Promise, not by throwing -- per MDN the
        // modern signature is Promise-returning, and a denial right after the user's own ESC is
        // GUARANTEED. So this try/catch could never fire the warn it exists for, and the rejection went
        // unhandled instead. Both paths are handled now, because older engines still return undefined.
        try {
          const p = canvasRef.current?.requestPointerLock?.();
          if (p && typeof p.catch === 'function') p.catch((e) => console.warn('pointer lock denied', e));
        } catch (e) {
          console.warn('pointer lock denied', e);
        }
      }
    });
    return () => {
      useGameStore.setState({ requestPointerLock: null });
    };
  }, []);

  // SHADOW FRUSTUM — DERIVED from renderDistance, 2026-09-22 (was a hardcoded +/-100 box).
  //
  // The old box was world-anchored and 200 units wide, while the sun sat at a constant [50,100,50] with no
  // `target` — so three.js aimed it at the world ORIGIN and the shadowed region was a fixed 200x200 patch
  // around spawn. The world streams around the player indefinitely (CHUNK_SIZE 16, renderDistance 2/3/4,
  // no position clamp found), so past ~100 units from spawn the entire world silently lost its sun
  // shadows — while still paying to render a 2048^2 shadow map every frame for a region the player had
  // left. <Atmosphere> now moves the light and its target with the player, which is what makes an extent
  // this tight correct rather than a downgrade.
  //
  // The extent now covers exactly what is LOADED and no more: renderDistance chunks in each direction,
  // plus half a chunk of margin so geometry at the edge still casts. That makes the shadow map denser at
  // the same byte cost — at high, 2048px over 144 units is ~14 px per world unit against the old ~10, so
  // voxel shadows get SHARPER while the wasted coverage goes away. Deriving it also means a tier that
  // lowers renderDistance automatically tightens its shadows instead of spreading the same pixels wider.
  // Under WebGPU the sun draws in cascades over the view instead (render/sunCascades.js); these are the tier's splits,
  // null where the tier keeps the one map.
  const cascadeSplits = CASCADE_SPLITS[qualityTier] ?? null;
  const shadowConfig = useMemo(() => {
    const CHUNK = 16; // src/world/terrain.worker.js CHUNK_SIZE
    const extent = (renderDistance + 0.5) * CHUNK;
    return {
      mapSize: [q.shadowMapSize, q.shadowMapSize],
      // The frustum the light looks THROUGH; <Atmosphere> keeps it centred on the player.
      extent,
      camera: {
        left: -extent,
        right: extent,
        top: extent,
        bottom: -extent,
        near: 0.1,
        // The light rides SUN_OFFSET above the player, so `far` only has to span that offset plus the
        // depth of the world below — not a fixed world distance.
        far: 400,
      },
    };
  }, [q.shadowMapSize, renderDistance]);

  return (
    <div style={{ width: '100%', height: '100%', position: 'absolute', top: 0, left: 0, zIndex: 0 }}>
      <Canvas
        shadows
        // THE FRAME CAP'S MODE LIVES HERE, not in FrameCap: R3F re-applies this prop on every Canvas render, so a
        // setFrameloop('demand') from inside was overwritten back to 'always' by the next re-render (the first
        // version did exactly that — the e2e read 'always' under a 60 cap). FrameCap only paces the renders.
        frameloop={pace.loop}
        // THE PIXEL BUDGET (render/pixelBudget.js): the tier names the pixels it can afford, the window decides the
        // ratio, recomputed on resize. Capture keeps the legacy [1, 2] range its baselines were shot under.
        // e2eDpr (devtest/e2eDpr.js): the e2e suite's pixel-ratio cap, a no-op outside it. It wraps the whole expression,
        // so every leg is capped and the cap applies after the budget.
        dpr={e2eDpr(isPerfProbe() ? PROBE_DPR : isCaptureMode ? [1, CAPTURE_DPR_CAP] : liveDpr)}
        className="w-full h-full"
        // `?renderer=webgpu` (render/rendererBackend.js): the same options, given to three's WebGPURenderer by an async
        // factory R3F awaits, fetched only then. Without the flag R3F builds its WebGLRenderer from them, as always.
        gl={WEBGPU ? (defaults) => import('./render/webgpuRenderer.js').then((m) => m.createWebGPURenderer(defaults, GL_OPTIONS)) : GL_OPTIONS}
        camera={{
          fov: 75,
          near: 0.1,
          // Past the horizon ring (world/farField.js HORIZON_OUTER, 2.6 km): the wild lands' ranges stand that far off.
          far: 3000,
          position: [0, 30, 0]
        }}
        onCreated={({ gl, camera, scene }) => {
          camera.rotation.order = 'YXZ';
          camera.rotation.set(0, 0, 0);
          camera.lookAt(0, 30, -100);
          // On WebGL tone mapping is the <ToneMapping> EFFECT in the composer (the EffectComposer overrides
          // gl.toneMapping); only a WebGPURenderer, which has no composer yet, gets it here (configureCreatedRenderer).

          if (typeof window !== 'undefined') {
            window.__threeScene = scene;
            window.__threeCamera = camera;
          }

          const canvasEl = gl.domElement;
          canvasRef.current = canvasEl; // the element requestPointerLock targets (desktop mouse-look)
          // Context loss/restore. render/glDiagnostics.js owns the listeners: it preventDefault()s a loss and COUNTS it
          // for the Show Stats readout. game/contextRecovery.js owns what a loss and a restore DO: a loss marks the store
          // and releases a locked pointer, so the panel can be clicked; a restore asks for the sun's shadow again, and
          // the panel (ui/ContextLossPanel.jsx) stays up until three has DRAWN since, so its going away means the world
          // is on screen again, not merely that the browser said the context is back.
          const setLost = (lost) => useGameStore.getState().setIsWebGLContextLost(lost);
          watchContextLoss(canvasEl, useGameStore, {
            lost: () => onContextLost({ setLost }),
            restored: () => onContextRestored(gl, { setLost }),
          });
          // A real WebGPU device fires no canvas event when it is lost: three r187 reports it only through
          // renderer.onDeviceLost, and never restores it. Without this the game froze with no panel; with it the same
          // panel offers its save and reload into this world. There is no restore leg, as three has none to hear.
          watchDeviceLoss(gl, useGameStore, { lost: () => onContextLost({ setLost }) });
          configureCreatedRenderer(gl);
          setUpscaling(gl.backend?.isWebGPUBackend === true);
          // DEV-only: which renderer and backend drew, and the tone mapping left on it after R3F's configure
          // (tests/e2e/renderer-webgpu.spec.js reads both).
          if (import.meta.env.DEV) {
            registerTestHook('readRenderer', () => ({
              backend: trackedRenderer(),
              neutralToneMapping: gl.toneMapping === NeutralToneMapping,
              terrainMaterial: activeTerrainMaterial().name || activeTerrainMaterial().type,
              blockAnisotropy: sharedVoxelTextures().anisotropy,
            }));
            // DEV-only: a rules spec drops the scenery it never reads (devtest/leanScene.js says what and why).
            registerTestHook('leanScene', (opts) => holdLean(scene, gl, opts));
            // The e2e fixture's `lean` option, from the first frame ('blind' also draws nothing).
            if (window.__e2eLean) holdLean(scene, gl, { blind: window.__e2eLean === 'blind' });
          }
          if (import.meta.env.DEV) {
            // DEV-only: the context-loss e2e loses and restores THIS canvas's context the way the browser would. The
            // extension is taken now, while the context is alive (getExtension on a lost context returns null). Under
            // the WebGPU renderer it is its WebGL 2 backend's context; a real WebGPU device has none to lose this way.
            const ctx = gl.isWebGPURenderer ? gl.backend?.gl : gl.getContext();
            const lose = ctx?.getExtension?.('WEBGL_lose_context') ?? null;
            registerTestHook('webglContext', (op) => {
              if (!lose) return false;
              if (op === 'lose') lose.loseContext();
              else lose.restoreContext();
              return true;
            });
            // DEV-only: the device-loss e2e reports a lost WebGPU device the way three's WebGPU backend does
            // (device.lost resolving into renderer.onDeviceLost). A browser gives a page no way to lose its own device.
            registerTestHook('loseWebGPUDevice', () => {
              if (!gl.isWebGPURenderer) return false;
              gl.onDeviceLost({ api: 'WebGPU', message: 'e2e', reason: 'unknown', originalEvent: null });
              return true;
            });
          }
          // The renderer the readout and the lookbook seam (render/lookbookSeam.js) report: GL renderer, dpr in force.
          trackRenderer(gl);
          fitFilteringToRenderer(sharedVoxelTextures(), trackedRenderer()); // a software rasteriser drops anisotropy
        }}
      >
        <CaptureClockTicker />
        <WorldClockTicker />
        {/* render/canvasPace.js `governor`: never under the capture harness or the perf probe, and never behind the
            title, whose own pace it would read as a slow machine. Unmounted there, so play starts it fresh. */}
        {pace.governor && (
          // S2-A-M4a: tier recovery. Previously onDecline ratcheted the tier ONE-WAY toward
          // `low` under any transient FPS dip and never recovered. onIncline mirrors it:
          // low->med->high on sustained FPS headroom. Steady-state oscillation is prevented
          // by drei's `bounds` dead-zone (neither incline nor decline fires while avg FPS sits
          // between [lower, upper]); `factor` starts mid (0.5 -> can move either direction).
          // KNOWN RECOVERY RESIDUES -> S3 (real-device tuning; not validatable in CI):
          //  (1) `flipflops={3}` counts TOTAL incline+decline transitions (NOT reversals); once
          //      exceeded drei sets fallback and STOPS sampling, freezing the tier. A normal
          //      warm-up climb (low->med->high = 2 inclines) + one dip already hits 3, so
          //      adaptation can freeze early. S3 must re-tune flipflops/bounds on real devices.
          //  (2) No onFallback handler -> a flipflop-exhausted device strands at its last tier
          //      (the one-way ratchet can RE-EMERGE post-fallback). S3: add onFallback pinning
          //      a safe-middle tier.
          //  (was 3) The weather density lever is now REACTIVE (WeatherSystem reads qualityTier via a
          //      useGameStore selector + count-keyed useMemos) -> it re-thins/restores on a runtime tier
          //      change. RESOLVED; only (1)+(2) remain as real-device S3 tuning residues.
          // So onIncline ADDS recovery (the ratchet is no longer strictly one-way at the happy
          // path) but is not yet bulletproof. The whole monitor stays inside !isCaptureMode so
          // the deterministic forced-high capture path is never perturbed by recovery logic.
          // flipflops REMOVED 2026-09-22 (was 3), restoring drei's own default of Infinity.
          // Read from the installed drei source: `flipflops = Infinity` IS the default, and the sampler opens
          // with `if (api.fallback) return;` under the comment "If the fallback has been reached do not continue
          // running samples". So exceeding it does not merely stop reacting — it stops SAMPLING, permanently,
          // for the rest of the session.
          //
          // The residue note above already had the arithmetic: a normal warm-up climb (low->med->high = 2
          // inclines) plus one dip is 3, so adaptation froze almost immediately and every later thermal or load
          // change was invisible. Oscillation is already prevented by the `bounds` dead zone — that is the
          // mechanism whose job it is; a transition budget was doing it by switching the instrument off.
          //
          // WHAT THIS STILL DOES NOT FIX, and it is the important half: PerformanceMonitor samples FRAME RATE,
          // and frame rate is not a measure of COST. A machine pinned at 100% GPU while holding a comfortable
          // 60 fps sits inside the [50, 90] dead zone forever and never declines — which is exactly the case
          // that spins the fans on a high-refresh laptop. No rate-based governor can see it. The answer is to
          // make `high` cheap enough to be safe rather than to tune the monitor, which is why the MSAA and
          // god-ray changes alongside this matter more than this line does.
          //
          // 2026-10-27 (plan 2026-10-27-crafty-steady-cool item d): every decision now goes through governorStep, i.e.
          // render/tierGovernor.js — a decline blocks re-inclining to that tier for 60 s and the second decline
          // settles the tier for the session. And the monitor is mounted only while the canvas runs at its PLAY pace:
          // it counts rendered frames, so behind the title it read a slow GPU and declined; an unmount
          // also discards the samples taken while paced, so play resumes with a fresh window.
          governorSamples(pace, frameCap) && (
            <PerformanceMonitor
              // Keyed on the tier: a step mounts a fresh monitor, and its first window — the step's own cost — is warm-up
              // (governorStep ignores it; render/tierGovernor.js rule 4).
              key={qualityTier}
              // render/FrameCap.jsx governorBounds: under the frame cap, a 60 Hz display's bounds, whatever drei has seen.
              bounds={(refreshrate) => governorBounds(refreshrate, frameCap)}
              factor={0.5}
              onDecline={(api) => governorStep('decline', api)}
              onIncline={(api) => governorStep('incline', api)}
            />
          )
        )}
        {/* <AdaptiveDpr pixelated /> DELETED 2026-10-27 (plan 2026-10-27-crafty-steady-cool item d): drei's AdaptiveDpr
            acts only on performance.regress(), and nothing in src calls it — it was mounted and never did anything. The
            dpr is the pixel budget's (render/pixelBudget.js), stepped by the tier. */}
        {import.meta.env.DEV && <FrameStall />}
        {/* FRAME CAP (render/FrameCap.jsx): paces the 'demand' loop the Canvas prop above switches on. */}
        <FrameCap fps={pace.fps} active={pace.loop === 'demand'} testHooks drivesHud />

        <Atmosphere shadowConfig={shadowConfig} cascadeSplits={cascadeSplits} />
        {/* The fixed per-tier set of point lights every chest beacon, cast, impact, beast core and boss light borrows
            (render/lightPool.jsx): the light count never changes with play, so no lit shader re-links mid-game. */}
        <PointLightPool />
        <LanternLights />

        {/* W2 ocean: the stylized tropical-toon Gerstner water plane (replaces the old voxel water
            tops -- the mesher no longer emits water faces). Capture-frozen wave phase. */}
        <Ocean />

        {/* The far horizon: land and sea beyond the loaded chunks, sunk under them, from the same surface
            formula (world/farField.js). Without it the world ended in fog at ~72 m while the camera sees 500. */}
        <FarFieldSlot renderDistance={renderDistance} />

        {/* S1-D-M3: always-on warm light motes (spec §5① "drifting light motes").
            Tier-gated count; capture-frozen drift; mood-tinted. Suppressed in the
            sky-studio subject cards (captureStudio) so the cloud doesn't bleed across
            the framed hero — it stays on in gameplay + all in-world capture frames. */}
        {!captureStudio && <LightMotes count={q.moteCount} />}

        <PanelBoundary><Suspense fallback={null}><WeatherSystem /></Suspense></PanelBoundary>
        {/* Storm lightning (EXTERNAL-BASELINE-R2 #4): flash + thunder while a storm is on; inert under capture. */}
        <LightningDriver />

        {/* Desktop mouse-look — our own pointer-lock handler (src/input/pointerLook.js), replacing drei's
            pointer-lock controls. drei's PLC only rotated while its EXACT canvas was pointerLockElement
            (element-match-fragile + drei/three version-drift prone) AND was untestable in the headless
            harness, so a dead camera slipped with no gate. Ours is lenient (rotates while ANY lock is held)
            + reuses the tested applyLook math + has a unit test. Lock requests target the canvas
            (requestPointerLock above); lock-state tracking (active/menu) stays in Components' pointerlock
            listeners; the prior drei auto-lock-on-click problem (KEVIN-FIX C4) is gone with drei removed. */}
        <PointerLook />

        <PositionTracker />

        <Suspense fallback={null}>
          <GPUSparkSystem />
          <PanelBoundary><Suspense fallback={null}><ElementZoneRenderSystem /></Suspense></PanelBoundary>
          <Physics gravity={[0, -30, 0]} paused={isCaptureMode}>
            {import.meta.env.DEV && <PerfProbeSystem />}
            <SpatialAudioController />
            <MinecraftWorld />

            <Player isWorldBuilt={isWorldBuilt} />

            {/* After the world and the player: the boot's attempt is taken back on the world's first frame. */}
            <BootSettle />

            <EnhancedMagicSystem />
            <ArmsSlot />

            <NPCSystem />

            {withFriends && <Suspense fallback={null}><CoopScene /></Suspense>}

            <Nametags />

            {dragonMounted({ bossActive, dragonDying }) && (
              <LazyDragon
                bossActive={bossActive}
                dying={dragonDying}
                bossPositionRef={bossPositionRef}
                bossPhase={bossPhase}
                bossHealth={bossHealth}
                bossTier={bossTier}
              />
            )}
          </Physics>

          <Sun onReady={setSunMesh} />

          {/* multisampling={0} — MEASURED-COST CHANGE, 2026-09-22.
              @react-three/postprocessing defaults `multisampling` to 8 and `frameBufferType` to
              HalfFloatType (both read from the installed dist, not from memory). Passing no prop therefore
              allocated an 8x multisampled RGBA16F render target at full canvas resolution and resolved it
              with blitFramebuffer EVERY FRAME. MEASURED CORRECTION 2026-09-22: the GPU grants 4, not 8.
              `MAX_SAMPLES` reads 4 on a real ANGLE Metal / Apple M3 Max context, so the requested 8 was
              always CLAMPED. The cost is 8 bytes per sample x 4 samples x canvas px = ~236 MB at
              1728x1117 dpr2, not the ~471 MB first written here from the REQUESTED count. Half the
              figure, same verdict: a redundant multisampled buffer, reallocated on every canvas resize.

              And <SMAA/> is four lines below, doing shader-based antialiasing on the resolved image. So the
              chain paid for hardware 8x MSAA AND a full AA pass. SMAA is the standard substitute and its
              presence here is what makes 0 the right value rather than a lower one; this is not "AA off".

              THE GL-STORM HYPOTHESIS THAT LIVED HERE IS REFUTED — by controlled
              measurement, not by doubt. This comment named the per-frame MSAA resolve as the prime suspect
              for the `GL_INVALID_OPERATION: glBlitFramebuffer` storm. It is not the cause. Measured on real
              ANGLE Metal, production build, full chain: 0 errors over 1672 frames with multisampling={0},
              and 0 over 1783 frames with the package default. Identical, so the MSAA path is uninvolved.
              The fix was upstream — postprocessing 6.39.5 (078a6d1) stopped EffectComposer building its
              stable depth texture with DepthTexture.clone(), which on three r172 shares one GPU image
              between a texture and its clones. Confirmed for r172 at pmndrs/postprocessing#750.
              This prop stays on its own merits: a redundant buffer is still redundant.

              To revert: delete the prop. Tests/scripts/effect-chain-cost pins it and will red. */}
          {/* pmndrs postprocessing is WebGL only: under `?renderer=webgpu` the chain is rebuilt on three's node
              PostProcessing in the WebGPU plan's step 3, and until then the renderer tone maps (rendererBackend.js). */}
          {WEBGPU ? <NodePostFxSlot sunMesh={sunMesh} withGodRays={withGodRays} budgetDpr={budgetDpr} /> : <PostFX sunMesh={sunMesh} withGodRays={withGodRays} />}
          {/* drei's Preload compiles through WebGLRenderer.compile and renders a WebGL cube target; three's
              WebGPURenderer has neither in that form. */}
          {!WEBGPU && <Preload all />}
        </Suspense>

        {/* Its own boundary: the readout is lazy (ui/panels/lazyPanels.js), and a suspend in the scene's boundary would
            hide the world and unsubscribe its useFrame callbacks (render/dragonLoader.js says how). */}
        {showStats && <Suspense fallback={null}><FrameStats capActive={capActive} /></Suspense>}
      </Canvas>
    </div>
  );
});
