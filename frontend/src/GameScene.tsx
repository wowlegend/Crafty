import React, { Suspense, useMemo, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';
import { Canvas } from '@react-three/fiber';
import type { Mesh, WebGLRendererParameters } from 'three';
import { useGameStore } from './store/useGameStore.jsx';
import { PerformanceMonitor } from '@react-three/drei/core/PerformanceMonitor.js';
import { PointerLook } from './render/PointerLook.ts';
import { SpatialAudioController } from './render/SpatialAudioController.ts';
import { LightningDriver } from './render/LightningDriver.ts';
import { Physics } from '@react-three/rapier';
import './game/goneBodies.ts'; // before the first body is made
import { filmCovers, isRecorded, useRecorded } from './night/recorded/recorded.ts';
import { TIERS, graphicsLostAt, readDeviceSignals } from './render/quality';
import { CASCADE_SPLITS } from './render/sunCascades.js';
import { useWindowFocused } from './render/useWindowFocused.js';
import { Atmosphere } from './render/Atmosphere.jsx';
import { WaterSurface } from './render/WaterSurface.tsx';
import { FarFieldSlot } from './world/FarFieldSlot.tsx';
import { LightMotes } from './render/LightMotes.jsx';
import { Sun } from './render/Sun';
import { Player } from './player/Player.tsx';
import { PositionTracker } from './systems/PositionTracker';
import { BootSettle } from './systems/BootSettle.jsx';
import { MinecraftWorld } from './world/Terrain';
import { ArmsSlot } from './arms/ArmsSlot.jsx';
import { PowersSlot } from './powers/PowersSlot.tsx';
import { NPCSystem } from './systems/SimplifiedNPCSystem';
import { Nametags } from './render/Nametags';
// The dragon is its own chunk, mounted only while a fight is on (dragon/loader.ts).
import { LazyDragon, dragonMounted } from './dragon/loader.ts';
import { e2eDpr } from './devtest/e2eDpr.js';
import { WorldClockTicker } from './systems/WorldClockTicker.jsx';
import { FrameCap, governorBounds } from './render/FrameCap.ts';
import { createStill, hearNews, worldStands } from './render/stillPicture.ts';
import { startTerrain } from './world/terrainStream.ts';
import { inCompany, onCompany } from './net/players.ts';
import { beat } from './render/browserBeat.ts';
import { DiaryKeeper } from './render/DiaryKeeper.tsx';
import { FrameStats } from './ui/panels/lazyPanels.js';
import { lazySlot } from './utils/late.ts';
import { WeatherSystem } from './render/WeatherSystem.tsx';
import { watchDeviceLoss, trackRenderer, trackedRenderer } from './render/glDiagnostics.js';
import { configureCreatedRenderer } from './render/createdRenderer.js';
import { packWith } from './render/packer.ts';
import { ChainDrawsAlone, NodePostFX } from './render/nodePostFx.tsx';
import { Shutter } from './render/Shutter.tsx';
import { paceFor, TITLE_IDLE_MS } from './render/canvasPace.js';
import { useIdle } from './render/useIdle.ts';
import { usePixelBudgetDpr, upscaledDpr } from './render/pixelBudget.js';
import { leftTier } from './render/deviceTier.ts';
import { createGovernor, governorDecline, governorEases, governorIncline, governorSamples, governorWarm, renderDistanceFor, settledAfter } from './render/tierGovernor.js';
import { quietFor } from './utils/turns.ts';
import { useOwnHero } from './game/heroes.ts';
import { fetchAhead, heroAhead } from './render/fetchAhead.ts';
import { DRAGON_MODEL_URL } from './dragon/model.ts';
import { registerTestHook } from './devtest/testBridge.ts';
import { holdLean } from './devtest/leanScene.ts';
import { sharedVoxelTextures, fitFilteringToRenderer } from './world/proceduralTextures.js';
import { FrameStall } from './devtest/FrameStall.tsx';
import { PointLightPool } from './render/lightPool.jsx';
import { LanternLights } from './render/LanternLights.jsx';
import { useSquadPersistence } from './world/useSquadPersistence.ts';
import { onDeviceLost } from './game/contextRecovery.ts';
import type { Triple } from './types/place.ts';

// What flies about waits for the world, as the arms' pictures do.
const ScatterView = lazySlot(() => import('./scatter/ScatterView.tsx'));
const CoopScene = lazySlot(() => import('./net/ui/CoopScene.tsx').then((m) => ({ default: m.CoopScene })));

// Bright sun disc in the sky — the GodRays light source. Follows the camera at a
// fixed mood-driven direction (reads as infinitely far) and tints with the mood sun colour.
// Sun extracted -> src/render/Sun.jsx (v6 de-monolith A2.1).

// Step 2: Spatial Audio Controller — bridges SoundProvider buffers to THREE.PositionalAudio with custom cavern reverb
// SpatialAudioController extracted -> src/render/SpatialAudioController.ts (v6 de-monolith A2.6).


// Desktop mouse-look: attach our own pointer-lock look handler to the live R3F camera (replaces drei's
// pointer-lock controls). Renders nothing.
// PointerLook extracted -> src/render/PointerLook.ts (v6 de-monolith A2.4).

// The renderer's construction options. Built once: R3F reads `gl` only when it creates the renderer.
const GL_OPTIONS = {
  antialias: false, // Post-processing handles AA
  alpha: false,
  depth: true,
  stencil: false,
  powerPreference: 'high-performance',
} satisfies WebGLRendererParameters;

/** Whether what is in play can be judged: true for good once all that was on its way is in (render/tierGovernor.ts rule 6). */
function useSettled(playing: boolean) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!playing || settled) return undefined;
    const from = performance.now(), timer = setInterval(() => { if (settledAfter(performance.now() - from, quietFor())) setSettled(true); }, 1000);
    return () => clearInterval(timer);
  }, [playing, settled]);
  return settled;
}

/** False until `value` is first true, then true for the life of the component (React's derived-state pattern). */
function useLatch(value: boolean) {
  const [latched, setLatched] = useState(value);
  if (value && !latched) setLatched(true);
  return latched || value;
}

/** What App tells the scene: the fight's numbers one by one, since a new object each render would defeat the memo; and not the dragon's health,
 *  or every blow on it would redraw the whole scene. */
interface SceneProps {
  isWorldBuilt: boolean;
  bossActive: boolean;
  bossPositionRef: RefObject<Triple | null>;
  bossPhase: number;
  bossTier: number;
  showStats: boolean;
}

export const GameScene = React.memo(function GameSceneRender({
  isWorldBuilt,
  bossActive,
  bossPositionRef,
  bossPhase,
  bossTier,
  showStats
}: SceneProps) {
  // The opening film waits for its dragon (night/opening.ts), and the recorded one ends at the player's own hero.
  useEffect(() => {
    const { hearthLit, opened } = useGameStore.getState(), films = hearthLit === false && !opened, played = isRecorded();
    fetchAhead(films && !played ? [DRAGON_MODEL_URL] : []);
    if (films && played) heroAhead(useOwnHero.getState().hero);
  }, []);
  const canvasRef = useRef<HTMLCanvasElement>(null); // the canvas (set in onCreated) — the element we pointer-lock
  const withFriends = useGameStore((s) => s.withFriends);
  const qualityTier = useGameStore((s) => s.qualityTier);
  const dragonDying = useGameStore((s) => s.dragonDying);
  // (sunAboveHorizon is no longer subscribed here: it used to re-render this scene to mount/unmount the GodRays pass at
  // every dawn and dusk. render/nodePostFx.tsx reads it as it draws, over a chain built once.)
  const frameCap = useGameStore((s) => s.frameCap);
  // Written only by MenuSystem: the title's opaque picture covers this canvas, under a page opened from it too.
  const atTitle = useGameStore((s) => s.atTitle);
  const drawn = useGameStore((s) => s.worldDrawn); // until then a frame's length says how long shaders take to build
  const filmCovering = useRecorded(filmCovers);
  // A friend can be in the world of a host who still sits at the title: their monsters walk by this canvas's frames.
  const friendIn = useSyncExternalStore(onCompany, inCompany);
  const titleIdle = useIdle(atTitle && !friendIn, TITLE_IDLE_MS);
  // How often this canvas draws — render/canvasPace.js, the one decision.
  // A panel's scrim (MenuSystem publishes it) paces the canvas to 30; an unfocused desktop window to 10 (item g).
  const panelCovering = useGameStore((s) => s.panelCovering);
  const [finePointer] = useState(() => !readDeviceSignals().coarsePointer);
  const focused = useWindowFocused({ finePointer });
  // A player who asked for friends keeps the full rate there: a friend can come in, or be in, while they look at another window.
  const pace = paceFor({ frameCap, titleCovering: atTitle, titleIdle, filmCovering, worldDrawn: drawn, panelCovering, unfocused: !focused && !withFriends });
  // And whether it draws at all, once a paused world has settled (render/stillPicture.ts).
  const [still] = useState(() => createStill(() => worldStands() && startTerrain().streamer.pending() === 0));
  useEffect(() => hearNews(still), [still]);
  // The PLAYER's frame cap in force, for the Show Stats readout (render/FrameStats.jsx): the setting.
  // Not `pace.loop`: behind the title, a panel or an unfocused window that is the reduced pace,
  // which the readout's own drawn-frame count already shows, and the cap line names the setting that play will run at.
  const capActive = frameCap > 0;
  const q = TIERS[qualityTier as keyof typeof TIERS] || TIERS.low;
  const budgetDpr = usePixelBudgetDpr(qualityTier);
  // three's TAAU rebuilds the frame (render/nodePostFx.tsx): the canvas draws up to UPSCALE times sharper than the budget, and the world is still
  // shaded at the budget's pixels.
  const liveDpr = typeof window !== 'undefined' ? upscaledDpr(budgetDpr, window.devicePixelRatio) : budgetDpr;
  // On a coarse pointer the render distance is pinned to the boot tier (render/tierGovernor.js renderDistanceFor).
  const renderDistancePin = useGameStore((s) => s.renderDistancePin);
  const renderDistance = renderDistanceFor(qualityTier, renderDistancePin);
  // THE TIER GOVERNOR (render/tierGovernor.js): one per canvas, for the session. The one path from a PerformanceMonitor
  // decision (or the DEV signal hook below) to the store.
  const [governor] = useState(() => createGovernor(graphicsLostAt()));
  const settled = useSettled(drawn && !atTitle);
  const governorStep = useRef((kind: 'decline' | 'incline', monitor?: { index: number }) => {
    // A monitor's first window is warm-up (render/tierGovernor.js governorWarm). The DEV signal hook passes no monitor.
    if (monitor && !governorWarm(monitor.index)) return null;
    const st = useGameStore.getState();
    if (st.pictureHeld) return null;
    const now = performance.now();
    const eased = monitor ? governorEases(governor, kind, now) : null;
    if (eased !== null) { if (eased !== st.pointsEased) useGameStore.setState({ pointsEased: eased }); return null; }
    const next = kind === 'decline'
      ? governorDecline(governor, st.qualityTier, now)
      : governorIncline(governor, st.qualityTier, now, st.qualityCeiling);
    if (kind === 'decline' && (next || st.qualityTier === 'low')) leftTier(st.qualityTier);
    if (next) { governor.eased = 0; useGameStore.setState({ pointsEased: 1 }); st.setQualityTier(next, st.litAs ?? st.qualityTier); }
    return next;
  }).current;
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // DEV-only: the governor e2e drives the same step PerformanceMonitor drives, and reads the governor's memory.
    registerTestHook('governorSignal', (kind) => governorStep(kind));
    registerTestHook('readGovernor', () => ({ ...governor, blockedUntil: { ...governor.blockedUntil } }));
  }, [governor, governorStep]);
  useSquadPersistence();
  // Sticky: GodRays mounts the first time any tier asks for it and stays mounted (toggled in place).
  const withGodRays = useLatch(q.godRays);
  // So does the ambient light under WebGPU: until a tier shows it, the world writes no albedo and no normal for it.
  const withAmbient = useLatch(q.ambient);
  const [sunMesh, setSunMesh] = useState<Mesh | null>(null);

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
          if (p && typeof p.catch === 'function') p.catch((e: unknown) => console.warn('pointer lock denied', e));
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
  const cascadeSplits = useGameStore((s) => CASCADE_SPLITS[s.litAs ?? s.qualityTier]) ?? null;
  const shadowConfig = useMemo(() => {
    const CHUNK = 16; // src/world/terrain.worker.js CHUNK_SIZE
    const extent = (renderDistance + 0.5) * CHUNK;
    return {
      mapSize: [q.shadowMapSize, q.shadowMapSize] as [number, number],
      // The frustum the light looks THROUGH; <Atmosphere> keeps it centred on the player.
      extent,
      camera: {
        left: -extent,
        right: extent,
        top: extent,
        bottom: -extent,
        near: 0.1,
        // The light stands 140 m up the sun's direction from the player, so `far` only has to span that and the depth of the
        // world below, not a fixed world distance.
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
        // ratio, recomputed on resize.
        // e2eDpr (devtest/e2eDpr.js): the e2e suite's pixel-ratio cap, a no-op outside it. It wraps the whole expression,
        // so every leg is capped and the cap applies after the budget.
        dpr={e2eDpr(liveDpr)}
        className="w-full h-full"
        gl={(defaults) => import('./render/webgpuRenderer.ts').then((m) => m.createWebGPURenderer(defaults, GL_OPTIONS))}
        camera={{
          fov: 75,
          near: 0.1,
          // Past the horizon ring (2.6 km): the wild lands' ranges stand that far off.
          far: 3000,
          position: [0, 30, 0]
        }}
        onCreated={({ gl, camera, scene, get }) => {
          // The scene root never moves. Left to rebuild its matrix, it would have every matrix under it multiplied anew
          // each frame, moved or not (Object3D.updateMatrixWorld's `force`).
          scene.matrixAutoUpdate = false;
          camera.rotation.order = 'YXZ';
          camera.rotation.set(0, 0, 0);
          camera.lookAt(0, 30, -100);
          if (typeof window !== 'undefined') {
            window.__threeScene = scene;
            window.__threeCamera = camera;
          }

          const canvasEl = gl.domElement;
          canvasRef.current = canvasEl; // the element requestPointerLock targets (desktop mouse-look)
          // The card took the graphics back: counted for the Show Stats readout (render/glDiagnostics.ts), and brought back or offered a way
          // back by game/contextRecovery.ts.
          watchDeviceLoss(gl, (away) => {
            void onDeviceLost({ gl, away, getState: useGameStore.getState, reopen: () => import('./render/webgpuRenderer.ts').then((m) => m.reopenWebGPU(gl as unknown as Parameters<typeof m.reopenWebGPU>[0])),
              lighter: () => { useGameStore.setState((s) => ({ qualityCeiling: s.qualityTier })); } }); // it does not climb back to what was lost
          });
          configureCreatedRenderer(gl);
          packWith(gl);
          // DEV-only: what drew (tests/e2e/_fixtures.js).
          if (import.meta.env.DEV) {
            registerTestHook('readRenderer', trackedRenderer);
            // DEV-only: a rules spec drops the scenery it never reads (devtest/leanScene.js says what and why).
            registerTestHook('leanScene', (opts) => holdLean(scene, gl, () => get().camera, opts));
            // The e2e fixture's `lean` option, from the first frame ('blind' also draws nothing).
            if (window.__e2eLean) holdLean(scene, gl, () => get().camera, { blind: window.__e2eLean === 'blind' });
          }
          if (import.meta.env.DEV) {
            // DEV-only: loses the graphics as the browser would (tests/e2e/graphics-lost.spec.js). The page's own destroy() really takes a card's
            // device away, but three leaves that one unsaid.
            registerTestHook('loseGraphics', () => {
              const { device } = (gl.backend ?? {}) as { device?: GPUDevice };
              if (!device) return false;
              device.destroy();
              gl.onDeviceLost?.({ api: 'WebGPU', message: 'e2e', reason: 'unknown', originalEvent: null });
              return true;
            });
          }
          // The renderer the readout and the lookbook seam (render/lookbookSeam.js) report: GL renderer, dpr in force.
          trackRenderer(gl);
          fitFilteringToRenderer(sharedVoxelTextures(), trackedRenderer()); // a software rasteriser drops anisotropy
        }}
      >
        <WorldClockTicker />
        {/* render/canvasPace.js `governor`: never behind the title,
            whose own pace it would read as a slow machine. Unmounted there, so play starts it fresh. */}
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
          // path) but is not yet bulletproof.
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
          settled && governorSamples(pace, frameCap) && (
            <PerformanceMonitor
              // Keyed on the tier: a step mounts a fresh monitor, and its first window — the step's own cost — is warm-up
              // (governorStep ignores it; render/tierGovernor.js rule 4).
              key={qualityTier}
              // render/FrameCap.jsx governorBounds: under the frame cap, a 60 Hz display's bounds, whatever drei has seen.
              bounds={(refreshrate) => governorBounds(refreshrate, frameCap, beat.halved)}
              factor={0.5}
              onDecline={(api) => governorStep('decline', api)}
              onIncline={(api) => governorStep('incline', api)}
            />
          )
        )}
        {/* <AdaptiveDpr pixelated /> DELETED 2026-10-27 (plan 2026-10-27-crafty-steady-cool item d): drei's AdaptiveDpr
            acts only on performance.regress(), and nothing in src calls it — it was mounted and never did anything. The
            dpr is the pixel budget's (render/pixelBudget.js), stepped by the tier. */}
        <ChainDrawsAlone />
        {import.meta.env.DEV && <FrameStall />}
        <DiaryKeeper playing={pace.governor && governorSamples(pace, frameCap)} />
        {/* FRAME CAP (render/FrameCap.jsx): paces the 'demand' loop the Canvas prop above switches on. */}
        <FrameCap fps={pace.fps} active={pace.loop === 'demand'} testHooks drivesHud asksBeat still={still} />

        <Atmosphere shadowConfig={shadowConfig} cascadeSplits={cascadeSplits} />
        {/* The fixed per-tier set of point lights every chest beacon, cast, impact, beast core and boss light borrows
            (render/lightPool.jsx): the light count never changes with play, so no lit shader re-links mid-game. */}
        <PointLightPool />
        <LanternLights />

        {/* W2 ocean: the stylized tropical-toon Gerstner water plane (replaces the old voxel water
            tops -- the mesher no longer emits water faces). */}
        <WaterSurface />

        {/* The far horizon: land and sea beyond the loaded chunks, sunk under them, from the same surface
            formula (world/farLevels.ts). Without it the world ended in fog at ~72 m while the camera sees 500. */}
        <FarFieldSlot renderDistance={renderDistance} />

        {/* S1-D-M3: always-on warm light motes (spec §5① "drifting light motes").
            Tier-gated count; mood-tinted. */}
        <LightMotes count={q.moteCount} />

        <WeatherSystem />
        {/* Storm lightning (EXTERNAL-BASELINE-R2 #4): flash + thunder while a storm is on. */}
        <LightningDriver />

        {/* Desktop mouse-look — our own pointer-lock handler (src/input/pointerLook.js), replacing drei's
            pointer-lock controls. drei's PLC only rotated while its EXACT canvas was pointerLockElement
            (element-match-fragile + drei/three version-drift prone) AND was untestable in the headless
            harness, so a dead camera slipped with no gate. Ours is lenient (rotates while ANY lock is held)
            + reuses the tested applyLook math + has a unit test. Lock requests target the canvas
            (requestPointerLock above); lock-state tracking (active/menu) stays in player/keys.ts's pointerlock
            listeners; the prior drei auto-lock-on-click problem (KEVIN-FIX C4) is gone with drei removed. */}
        <PointerLook />

        <PositionTracker />

        <Suspense fallback={null}>
          <ScatterView />
          <Physics gravity={[0, -30, 0]}>
            <SpatialAudioController />
            <MinecraftWorld />

            <Player isWorldBuilt={isWorldBuilt} />

            {/* After the world and the player: the boot's attempt is taken back on the world's first frame. */}
            <BootSettle />

            <ArmsSlot />
            <PowersSlot />

            <NPCSystem />

            {withFriends && <CoopScene />}

            <Nametags />

            {dragonMounted({ bossActive, dragonDying }) && (
              <LazyDragon
                bossActive={bossActive}
                dying={dragonDying}
                bossPositionRef={bossPositionRef}
                bossPhase={bossPhase}
                bossTier={bossTier}
              />
            )}
          </Physics>
        </Suspense>
        {/* Outside the world's boundary, so that its passes, the sky and the sea are building while the land is still made: a
            first visit waited six seconds for programs that began only once the land stood. */}
        <Sun onReady={setSunMesh} />
        <NodePostFX sunMesh={sunMesh} withGodRays={withGodRays} withAmbient={withAmbient} budgetDpr={budgetDpr} />
        <Shutter />

        {/* Its own boundary: the readout is lazy (ui/panels/lazyPanels.js), and a suspend in the scene's boundary would
            hide the world and unsubscribe its useFrame callbacks (dragon/loader.ts says how). */}
        {showStats && <Suspense fallback={null}><FrameStats capActive={capActive} /></Suspense>}
      </Canvas>
    </div>
  );
});
