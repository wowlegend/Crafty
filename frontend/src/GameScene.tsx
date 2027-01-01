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
import { TIERS, readDeviceSignals } from './render/quality';
import { CASCADE_SPLITS } from './render/sunCascades.js';
import { useWindowFocused } from './render/useWindowFocused.js';
import { Atmosphere } from './render/Atmosphere.jsx';
import { WaterSurface } from './render/WaterSurface.tsx';
import { lawOf, PULL } from './world/law.ts';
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
import { FrameStats } from './ui/panels/lazyPanels.js';
import { Later, lazySlot } from './utils/late.ts';
import { WeatherSystem } from './render/WeatherSystem.tsx';
import { watchDeviceLoss, trackRenderer, trackedRenderer } from './render/glDiagnostics.js';
import { configureCreatedRenderer } from './render/createdRenderer.js';
import { packWith } from './render/packer.ts';
import { ChainDrawsAlone, NodePostFX } from './render/nodePostFx.tsx';
import { Shutter } from './render/Shutter.tsx';
import { paceFor, TITLE_IDLE_MS } from './render/canvasPace.js';
import { useIdle } from './render/useIdle.ts';
import { usePixelBudgetDpr, upscaledDpr } from './render/pixelBudget.js';
import { easedTo, leftTier } from './render/deviceTier.ts';
import { CHUNK_SIZE } from './world/chunkLayout.ts';
import { createGovernor, governorDecline, governorEases, governorSamples, governorStands, governorWarm, renderDistanceFor, settledAfter } from './render/tierGovernor.js';
import { quietFor } from './utils/turns.ts';
import { useOwnHero } from './game/heroes.ts';
import { fetchAhead, heroAhead } from './render/fetchAhead.ts';
import { DRAGON_MODEL_URL } from './dragon/model.ts';
import { registerTestHook } from './devtest/testBridge.ts';
import { holdLean } from './devtest/leanScene.ts';
import { sharedVoxelTextures, fitFilteringToRenderer } from './world/blockTextures.ts';
import { FrameStall } from './devtest/FrameStall.tsx';
import { PointLightPool } from './render/lightPool.jsx';
import { LanternLights } from './render/LanternLights.jsx';
import { useSquadPersistence } from './world/useSquadPersistence.ts';
import { onDeviceLost } from './game/contextRecovery.ts';
import type { Triple } from './types/place.ts';

// What flies about waits for the world, as the arms' pictures do.
const DanceFloor = lazySlot(() => import('./dance/DanceFloor.tsx'));
const ScatterView = lazySlot(() => import('./scatter/ScatterView.tsx'));
// The village's fireworks go up nine seconds into a night that is a feast.
const Feast = lazySlot(() => import('./render/Feast.tsx').then((m) => ({ default: m.Feast })));
const WandererGround = lazySlot(() => import('./render/Wanderer.tsx').then((m) => ({ default: m.WandererGround })));
const IcefallsGround = lazySlot(() => import('./render/IcefallsView.tsx').then((m) => ({ default: m.IcefallsGround })));
const CaughtShip = lazySlot(() => import('./ship/CaughtShip.tsx').then((m) => ({ default: m.CaughtShip })));
const StandingWaveGround = lazySlot(() => import('./render/StandingWave.tsx').then((m) => ({ default: m.StandingWaveGround })));
const DiaryKeeper = lazySlot(() => import('./render/DiaryKeeper.tsx').then((m) => ({ default: m.DiaryKeeper })));
const CoopScene = lazySlot(() => import('./net/ui/CoopScene.tsx').then((m) => ({ default: m.CoopScene })));

// The renderer's construction options. Built once: R3F reads `gl` only when it creates the renderer.
const GL_OPTIONS = {
  antialias: false, // Post-processing handles AA
  alpha: false,
  depth: true,
  stencil: false,
  powerPreference: 'high-performance',
} satisfies WebGLRendererParameters;

/** Whether what is in play can be judged: true for good once all that was on its way is in (render/tierGovernor.ts settledAfter). */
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
  const pull = useGameStore((s) => PULL[lawOf(s.worldSeed)]), gravity = useMemo<[number, number, number]>(() => [0, -30 * pull, 0], [pull]);
  const withFriends = useGameStore((s) => s.withFriends);
  const qualityTier = useGameStore((s) => s.qualityTier);
  const dragonDying = useGameStore((s) => s.dragonDying);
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
  const [governor] = useState(() => createGovernor(useGameStore.getState().pointsEased, performance.now()));
  const settled = useSettled(drawn && !atTitle);
  const governorStep = useRef((kind: 'decline' | 'incline', monitor?: { index: number }) => {
    // A monitor's first window is warm-up (render/tierGovernor.js governorWarm). The DEV signal hook passes no monitor.
    if (monitor && !governorWarm(monitor.index)) return null;
    const st = useGameStore.getState();
    if (st.pictureHeld) return null;
    governorStands(governor, st.pointsEased, performance.now());
    const eased = monitor ? governorEases(governor, kind, performance.now(), st.qualityTier) : null;
    if (eased !== null) {
      if (kind === 'decline' && eased < 0.65) leftTier(st.qualityTier); // the next visit opens with the cheapest there is
      if (eased !== st.pointsEased) {
        useGameStore.setState({ pointsEased: eased });
        if (st.qualityTier === 'low') easedTo(eased);
      }
      return null;
    }
    const next = governorDecline(governor, st.qualityTier);
    if (next || st.qualityTier === 'low') leftTier(st.qualityTier);
    if (!next) return null;
    governor.eased = 0;
    useGameStore.setState({ pointsEased: 1 });
    st.setQualityTier(next, st.litAs ?? st.qualityTier);
    return next;
  }).current;
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // DEV-only: the governor e2e drives the same step PerformanceMonitor drives, and reads the governor's memory.
    registerTestHook('governorSignal', () => governorStep('decline'));
    registerTestHook('readGovernor', () => ({ ...governor }));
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
        // Right after the player's own Escape the browser always says no.
        Promise.resolve(canvasRef.current?.requestPointerLock?.()).catch((e: unknown) => console.warn('pointer lock denied', e)); // an iPhone has none
      }
    });
    return () => {
      useGameStore.setState({ requestPointerLock: null });
    };
  }, []);

  // The shadow covers what is loaded and half a chunk more, so that what stands at the edge still casts; <Atmosphere> keeps it on the player.
  // Or the sun draws in cascades over the view (render/sunCascades.ts): the tier's splits, null where it keeps the one map.
  const cascadeSplits = useGameStore((s) => CASCADE_SPLITS[s.litAs ?? s.qualityTier]) ?? null;
  const shadowConfig = useMemo(() => {
    const extent = (renderDistance + 0.5) * CHUNK_SIZE;
    return {
      mapSize: [q.shadowMapSize, q.shadowMapSize] as [number, number],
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
            void onDeviceLost({ gl, away, getState: useGameStore.getState, reopen: () => import('./render/webgpuRenderer.ts').then((m) => m.reopenWebGPU(gl as unknown as Parameters<typeof m.reopenWebGPU>[0])) });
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
            // DEV-only: loses the graphics as Safari does (tests/e2e/graphics-lost.spec.js), by the same word.
            registerTestHook('loseGraphics', () => {
              const { device } = (gl.backend ?? {}) as { device?: GPUDevice };
              device?.destroy();
              return !!device;
            });
          }
          // The renderer the readout and the lookbook seam (render/lookbookSeam.js) report: GL renderer, dpr in force.
          trackRenderer(gl);
          fitFilteringToRenderer(sharedVoxelTextures(), trackedRenderer()); // a software rasteriser drops anisotropy
        }}
      >
        <WorldClockTicker />
        {pace.governor && (
          // It counts drawn frames and not what they cost the card, so it is mounted only while the canvas runs at play's own pace, and keyed on the tier:
          // a step starts a fresh one, whose first window is not judged.
          settled && governorSamples(pace, frameCap) && (
            <PerformanceMonitor
              key={qualityTier}
              bounds={(refreshrate) => governorBounds(refreshrate, frameCap, beat.halved)}
              factor={0.5}
              onDecline={(api) => governorStep('decline', api)}
              onIncline={(api) => governorStep('incline', api)}
            />
          )
        )}
        <ChainDrawsAlone />
        {import.meta.env.DEV && <FrameStall />}
        <Later soon><DiaryKeeper playing={pace.governor && governorSamples(pace, frameCap)} /></Later>
        {/* FRAME CAP (render/FrameCap.jsx): paces the 'demand' loop the Canvas prop above switches on. */}
        <FrameCap fps={pace.fps} active={pace.loop === 'demand'} testHooks drivesHud asksBeat still={still} />

        <Atmosphere shadowConfig={shadowConfig} cascadeSplits={cascadeSplits} />
        {/* The fixed per-tier set of point lights every chest beacon, cast, impact, beast core and boss light borrows
            (render/lightPool.jsx): the light count never changes with play, so no lit shader re-links mid-game. */}
        <PointLightPool />
        <LanternLights />

        {/* W2 ocean: the Gerstner water plane (replaces the old voxel water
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
        <Later><Feast /></Later>

        <PointerLook />

        <PositionTracker />

        <Suspense fallback={null}>
          <ScatterView />
          <DanceFloor />
          <Physics gravity={gravity}>
            <SpatialAudioController />
            <MinecraftWorld />
            <WandererGround />
            <IcefallsGround />
            <StandingWaveGround />
            <CaughtShip />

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
