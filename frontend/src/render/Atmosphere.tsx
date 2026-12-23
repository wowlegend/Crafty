// The atmosphere: one component owns the gradient skydome, fog, the light rig (ambient, the one directional KEY light,
// hemisphere) and the smoothed danger mood. Each frame it lerps moodRef toward moodTarget(dangerLevel,
// weatherBoost), resolves THE SKY FRAME for the clock's cycle (render/mood.js sampleMood: the colour script under the
// danger overlays) into the one frame (skyFrameRef) every other reader reads: the sun
// billboard, the grade, the terrain and the far field. It is the ONLY caller of sampleMood (tests/gates/sky-readers-wiring-gates.test.jsx).
// In capture mode the mood SNAPS to target and the cycle is DECLARED
// (captureCycle), for deterministic frames.
import { setSkyLevel } from './skyLight.ts';
import { asSkyLight } from './skyLightSlot.ts';
import { bounceInto, landColour } from './skyAmbient.ts';
import { softenShadow } from './sunCascades.ts';
import { useRef, useMemo, useEffect, useLayoutEffect } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.tsx';
import { isCaptureMode } from '../devtest/captureMode.ts';
import {
  moodRef, moodTarget, sampleMood, skyFrameRef, captureCycle, liveCycle, sunDirRef, cloudCoverRef,
  lightningFlashRef,
} from './mood.ts';
import { advanceWind } from './wind.ts';
import { makeSkyDomeMaterial } from './skyDome.ts';
import { bloodSky } from './colourScript.ts';
import { cloudTint } from './cloudField.ts';
import { makeSkyClock, followSkyClock, resetSkyClock } from './skyClock.ts';
import { realDelta } from '../game/worldClock.ts';
import { DAWN_RUSH_UNITS_PER_SECOND, GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';
import { resetShadowForConfig } from './shadowReset.ts';
import { registerTestHook } from '../devtest/testBridge.ts';
import { cascadesDue, createCascadeSchedule, createShadowSchedule, shadowDue, shadowWorldEpoch, shadowCasterEpoch, type ShadowSchedule } from './shadowSchedule.ts';
import { CASCADE_COUNT, CASCADE_SPLITS, disposeCascades, sunCascadeFactory, type LiveSplits } from './sunCascades.ts';
import { aimShadow, makeShadowAim } from './shadowAim.ts';
import { ecs, mobsQuery, alliesQuery } from '../ecs/world.ts';
import { FLASH_COLOR, hemiWithFlash } from '../game/lightning.ts';
import { FOG_SEA_LEVEL, FOG_HEIGHT_FALLOFF, FOG_RESIDUAL, heightFogNodeFactory } from './heightFog.ts';

// The shadow's DYNAMIC CASTERS that live in the ECS (render/shadowSchedule.js): mobs and villagers, squad allies, and the
// loot and XP pickups (pickupVfx casts). The same component sets the systems use; miniplex reuses a query per key.
const lootQuery = ecs.with('isLootDrop', 'position');
const orbQuery = ecs.with('isXPOrb', 'position');

// The lightning flash's colour in the working (linear) space, parsed once.
const _flashColor = new THREE.Color(FLASH_COLOR);

// ─────────────────────────────────────────────────────────────────────────────
// S1-D-M3: HEIGHT / VALLEY-MIST FOG (subtle).
//
// Evolves the flat FogExp2 toward a height-fog feel — denser low (valley mist), clearer
// up — by patching three's standard fog ShaderChunks ONCE (global, idempotent). This
// touches NO material directly (terrain materials are off-limits this task) and adds NO
// new uniforms: it reuses the existing `fogDensity` uniform (already mood-driven by
// <Atmosphere> below, and SNAPPED in capture), so it is fully capture-deterministic — the
// height term is a pure function of world-space Y and the mood-snapped density. The profile
// reaches full strength at/below FOG_SEA_LEVEL and fades to a residual floor by
// FOG_SEA_LEVEL + FOG_HEIGHT_FALLOFF metres, so distant peaks read clear while the valley
// floor reads misty. Kept subtle (FOG_RESIDUAL floor) so it never crushes mid-height detail.
export { FOG_SEA_LEVEL, FOG_HEIGHT_FALLOFF, FOG_RESIDUAL };
let _heightFogPatched = false;
// EXPORTED for the gate. It mutates THREE.ShaderChunk, which is observable, so the patch can be
// asserted on what three will COMPILE rather than on what the source file says.
export function installHeightFog() {
  if (_heightFogPatched) return;
  _heightFogPatched = true;
  // Add a world-Y varying alongside three's view-depth fog varying.
  THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
	varying float vFogDepth;
	varying float vFogWorldY;
#endif`;
  // The world Y comes from mvPosition, the one input every stock shader that includes fog_vertex has built by then (the
  // stock chunk reads mvPosition.z). The sprite shader declares no `transformed` and builds mvPosition from
  // modelViewMatrix[ 3 ] (three 0.172 ShaderLib/sprite.glsl.js:15), so a chunk that reads `transformed` does not
  // compile for a fogged SpriteMaterial. mvPosition already carries instanceMatrix (each grass blade at its own
  // height, not its chunk's origin), batchingMatrix, skinning, morphs and the sprite's billboard offset.
  // viewMatrix is a rigid [ R | t ], so world = R^T ( view - t ), and GLSL's `v * M` is transpose( M ) * v. A camera
  // whose world matrix carries scale would misplace the height; no camera here is scaled or has a scaled parent.
  THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	vFogWorldY = ( ( mvPosition.xyz - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ) ).y;
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying float vFogWorldY;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`;
  // Distance fog as before, then a valley-mist height multiplier on the fog factor:
  // full strength at/below sea level, easing to FOG_RESIDUAL by sea+falloff.
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	float heightT = clamp( ( vFogWorldY - ${FOG_SEA_LEVEL.toFixed(1)} ) / ${FOG_HEIGHT_FALLOFF.toFixed(1)}, 0.0, 1.0 );
	float heightMul = mix( 1.0, ${FOG_RESIDUAL.toFixed(2)}, heightT );
	fogFactor *= heightMul;
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;
}
// Patch at module-eval time (when GameScene imports <Atmosphere>) — BEFORE any material
// compiles its fog shader, so terrain/water pick up the height term on first compile.
installHeightFog();


/** How far up the light's direction it stands: far enough that no ground is behind the shadow camera's `near`. A
 *  directional light's place means nothing else. */
const SUN_DISTANCE = 140;

/** Above this y-component the sun counts as above the horizon (god rays allowed). A small positive
 *  epsilon rather than 0: exactly at the horizon the screen-space projection is at its least stable,
 *  which is the three.js#18446 sign-flip region. */
export const SUN_HORIZON_EPS = 0.02;

interface ShadowConfig { mapSize: [w: number, h: number]; extent: number; camera: Record<'left' | 'right' | 'top' | 'bottom' | 'near' | 'far', number> }
type CascadeNode = ReturnType<NonNullable<ReturnType<typeof sunCascadeFactory>>>;
interface Cascades { node: CascadeNode; live: LiveSplits; views: THREE.Matrix4[]; schedules: ShadowSchedule[]; due: number[] }

export function Atmosphere({ shadowConfig, cascadeSplits: tierSplits }: { shadowConfig: ShadowConfig; cascadeSplits?: readonly number[] | null }) {
  const { scene, camera, gl } = useThree();
  const ambientRef = useRef<THREE.AmbientLight>(null);
  const sunRef = useRef<THREE.DirectionalLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  // Before the first frame compiles the lights: under WebGPU the hemisphere light is the sky itself (render/skyLightNode.ts).
  const skyLit = useRef(false);
  useLayoutEffect(() => { skyLit.current = asSkyLight(hemiRef.current); }, []);
  // A TIER CHANGE RE-BUILDS THE SHADOW (render/shadowReset.js): three keeps a light's first shadow target for life.
  const cam = shadowConfig.camera, [mapW, mapH] = shadowConfig.mapSize;
  // A LAYOUT effect: it runs in the same commit that applied the new mapSize and extents, before any frame can render.
  // A passive effect could let one rAF draw the new viewport over the old target — the bug, for a frame (review #11).
  // THE SUN IN CASCADES under WebGPU (render/sunCascades.js): three's CSMShadowNode takes the light's shadow, built
  // before the first frame compiles the lights. Its cascades clone the light's shadow when it first builds; until then a
  // change between cascaded tiers reaches them through the light's own mapSize and `live`. three compiles a light's
  // shadow into the lighting once, so a change between a tier's one map and the cascades mounts a new sun (its
  // `key` below): a new light is a new lighting hash, and every lit material rebuilds with the shadow it now has.
  const cascaded = !!tierSplits && !!sunCascadeFactory();
  const cascadeSplits = tierSplits ?? CASCADE_SPLITS.high ?? [];
  useLayoutEffect(() => {
    resetShadowForConfig(sunRef.current?.shadow, gl);
    softenShadow(sunRef.current?.shadow);
  }, [gl, mapW, mapH, cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far, cascaded]);
  // The light's aim point, and where its shadow is drawn from (render/shadowAim.js). three moves a target's and a stand's
  // matrices only when they are in the scene, and a directional light with no target aims at the world's origin.
  const sunTarget = useMemo(() => new THREE.Object3D(), []);
  const shadowStand = useMemo(() => Object.assign(new THREE.Object3D(), { target: sunTarget }), [sunTarget]);
  const aim = useMemo(makeShadowAim, []);
  useLayoutEffect(() => {
    const sun = sunRef.current;
    if (!sun) return undefined;
    scene.add(sunTarget, shadowStand);
    sun.target = sunTarget;
    // three draws a light's shadow from the light. The light follows the sun smoothly and the shadow turns in steps.
    const fromLight = sun.shadow.updateMatrices;
    sun.shadow.updateMatrices = () => fromLight.call(sun.shadow, shadowStand as unknown as THREE.DirectionalLight); // it reads where the two stand, and nothing else of a light
    return () => { scene.remove(sunTarget, shadowStand); };
  }, [scene, sunTarget, shadowStand, cascaded]);
  const cascadesRef = useRef<Cascades>(null);
  // THE SHADOW RENDERS ON DEMAND (render/shadowSchedule.js; plan 2026-10-27-crafty-steady-cool item h): three skips a
  // light whose shadow.autoUpdate and needsUpdate are both false; the useFrame below sets needsUpdate when one is due.
  const shadowSched = useMemo(createShadowSchedule, []);
  useLayoutEffect(() => {
    const make = sunCascadeFactory();
    const sun = sunRef.current;
    if (!cascaded || !make || !sun) return undefined;
    const live = { splits: cascadeSplits };
    const node = make(sun, live, shadowStand);
    sun.shadow.shadowNode = node;
    const views = Array.from({ length: CASCADE_COUNT }, () => new THREE.Matrix4());
    cascadesRef.current = { node, live, views, schedules: [shadowSched, ...createCascadeSchedule(CASCADE_COUNT - 1)], due: [] };
    return () => { cascadesRef.current = null; sun.shadow.shadowNode = null; disposeCascades(node); };
  }, [cascaded]); // built with its sun: a change between cascaded tiers moves it in place, below
  useLayoutEffect(() => {
    const c = cascadesRef.current;
    if (!c) return;
    c.live.splits = cascadeSplits;
    c.node.maxFar = cascadeSplits.at(-1) ?? c.node.maxFar;
    for (const { shadow } of c.node.lights) if (shadow) { shadow.mapSize.set(mapW, mapH); shadow.needsUpdate = true; }
    if (c.node.camera) c.node.updateFrustums();
  }, [cascadeSplits, mapW, mapH, cascaded]);
  // The tree casters' epoch the shadow last rendered with (render/shadowSchedule.js markShadowCastersChanged).
  const castersDrawnRef = useRef(-1);
  useLayoutEffect(() => {
    const sh = sunRef.current?.shadow;
    if (!sh) return;
    sh.autoUpdate = false;
    sh.needsUpdate = true;
  }, [cascaded]);
  // DEV-only: the live shadow target's real size, for the tier-change e2e (the bridge is tree-shaken in prod). `schedSun`
  // is the direction the shadow map last rendered from (render/shadowSchedule.js), so the light-script e2e can see that
  // the schedule is fed the KEY's direction (the moon at night), not the sun's under the ground.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // Under the cascades the light's own shadow draws nothing: its targets are the cascade lights' (render/sunCascades.js),
    // read as one size when every cascade has one and they agree.
    const liveMap = (sh: THREE.LightShadow) => {
      const lights = cascadesRef.current?.node.lights;
      if (!lights) return sh.map ? [sh.map.width, sh.map.height] : null;
      const maps = lights.flatMap((l) => (l.shadow?.map ? [[l.shadow.map.width, l.shadow.map.height]] : []));
      if (maps.length < lights.length) return null;
      return new Set(maps.map(String)).size === 1 ? maps[0] : maps.flat();
    };
    registerTestHook('readSunShadow', () => {
      const sh = sunRef.current?.shadow;
      return sh
        ? {
          mapSize: [sh.mapSize.x, sh.mapSize.y], map: liveMap(sh), cascaded: !!cascadesRef.current, autoUpdate: sh.autoUpdate,
          renders: shadowSched.renders, schedSun: shadowSched.sun ? [...shadowSched.sun] : null,
        }
        : null;
    });
  }, [shadowSched]);
  const sunAboveHorizonRef = useRef(true);
  const domeRef = useRef<THREE.Mesh>(null);
  const domeMat = useMemo(makeSkyDomeMaterial, []);
  const domeGeo = useMemo(() => new THREE.SphereGeometry(100, 32, 16), []);
  // prop-attached sky-dome material + geometry -> dispose on unmount
  useEffect(() => () => { domeMat.dispose(); domeGeo.dispose(); }, [domeMat, domeGeo]);
  // THE SKY'S CLOCK (render/skyClock.js): the 1 Hz game clock, followed every frame, so the light ramps instead of
  // stepping once a second.
  const skyClock = useMemo(makeSkyClock, []);

  useFrame((state, frameDelta) => {
    const delta = realDelta(frameDelta); // the sky's mood lerp is ambient: a freeze does not stop the day (R2.6)
    const st = useGameStore.getState();
    const cap = isCaptureMode();

    // W4-T8: the storm sky-darken boost is FORCED to 0 in capture. The weather state machine still ticks
    // during a capture (which runs >90s, longer than the 90s weather cycle), so a live weatherMoodBoost
    // would darken every frame captured after the first transition -> non-deterministic baselines. Capture
    // always renders the clear-sky mood; the storm darken is a live-play-only effect.
    // NIGHT IS NOT DANGER: the mood is the danger overlay only, so isDay is not passed.
    const target = moodTarget({ dangerLevel: st.dangerLevel, weatherBoost: cap ? 0 : st.weatherMoodBoost });
    if (cap) {
      moodRef.current = target; // snap -> deterministic capture frames
    } else {
      moodRef.current = THREE.MathUtils.lerp(moodRef.current, target, Math.min(1, delta * 2.0));
    }
    // THE CLOCK. cycleFraction drives the sun's orbit AND the whole colour script: night is the clock's, a moonlit blue, and the moon takes the key light.
    //
    // CAPTURE SAFETY, per CLAUDE.md: "a capture guard must RESET to a declared value, never early-return."
    // Freezing the clock wherever it happened to be would make every gated frame run-dependent, since boot length
    // varies 1.68-10.43s between processes. So capture renders at a DECLARED fraction (captureCycle): noon for a day
    // state and midnight for a night state. Live play goes
    // through liveCycle, which maps a corrupt (non-finite) gameTime to noon rather than to the key-less dawn.
    //
    // LIVE PLAY READS THE SKY CLOCK, NEVER st.gameTime DIRECTLY: gameTime is a 1 Hz step, and the light read from it
    // stepped once a second (the dawn key popped three times on its way up). followSkyClock moves toward it every frame.
    // Capture resets the sky clock, so a return to play snaps to the game clock instead of panning from before capture.
    if (cap) resetSkyClock(skyClock);
    // During the dawn rush (the captain's kill, W3-A N6a) the clock steps 60 units a tick: the sky follows at that rate.
    const rate = st.dawnRush ? DAWN_RUSH_UNITS_PER_SECOND : GAME_UNITS_PER_SECOND;
    const cycle = cap ? captureCycle(st) : liveCycle(followSkyClock(skyClock, st.gameTime, delta, rate));
    advanceWind(delta, st.weatherMoodBoost);
    const m = sampleMood(moodRef.current, cycle, skyFrameRef.current, bloodSky.at?.(st, cycle)); // what every other reader reads (Sun, MoodGradeDriver, Terrain, FarField)
    // The land under the player throws the light back up in its own colour. Capture keeps the hour's authored one.
    if (!cap) bounceInto(m, landColour(camera.position.x, camera.position.z), 1 - Math.min(1, Math.max(0, moodRef.current - 1)));
    // Above the horizon? The GodRays shaft is a screen-space effect whose light source is the sun
    // BILLBOARD, and three.js#18446 records that the official godrays example flips the shaft downwards
    // when "the signs of the sun's screen space position vector components change" — which an arcing sun
    // crosses by construction. It is also simply wrong to cast sun shafts at night. Published for the
    // effect's mount gate rather than solved inside the shader.
    const above = m.sunPos[1] > SUN_HORIZON_EPS;
    if (above !== sunAboveHorizonRef.current) {
      sunAboveHorizonRef.current = above;
      // EDGE-TRIGGERED, and that is what makes a store write legal here. Game-Loop-Isolation forbids
      // binding a useFrame to reactive state — but this fires only when the sun CROSSES the horizon,
      // twice per day/night cycle, not per frame. Mounting/unmounting an effect pass needs a real React
      // render, so a transient ref could not do the job; a per-frame write would have been the violation.
      useGameStore.setState({ sunAboveHorizon: above });
    }

    // Distance fog (terrain only -- the dome has fog:false). Background = horizon as a
    // base colour in case the dome ever fails to cover a pixel.
    if (!scene.fog) {
      scene.fog = new THREE.FogExp2(0x000000, 0.01);
      // The WebGPU renderer never compiles the patched fog chunks above, so it takes the valley mist as a node.
      const makeFogNode = heightFogNodeFactory();
      if (makeFogNode) scene.fogNode = makeFogNode(scene.fog);
    }
    const fog = scene.fog as THREE.FogExp2;
    fog.color.copy(m.fog);
    fog.density = m.fogDensity;
    ((scene.background ??= new THREE.Color()) as THREE.Color).copy(m.skyHorizon);

    // Gradient skydome -- follow the camera + push mood-blended colours/sun.
    if (domeRef.current) {
      domeRef.current.position.copy(camera.position);
      const u = domeMat.uniforms;
      u.topColor.value.copy(m.skyTop);
      u.midColor.value.copy(m.skyMid);
      u.horizonColor.value.copy(m.skyHorizon);
      // ...and the sky itself: a lightning flash whitens the dome, strongest overhead (0 outside a flash).
      const flash = lightningFlashRef.current;
      if (flash > 0) {
        u.topColor.value.addScalar(flash * 0.22);
        u.midColor.value.addScalar(flash * 0.16);
        u.horizonColor.value.addScalar(flash * 0.1);
      }
      // The dome's sun glow and disc: the key's glow colour, faded out with the daylight (0 at night and under the boss).
      u.sunColor.value.copy(m.glowColor).multiplyScalar(m.daylight);
      u.sunDir.value.fromArray(m.sunDir);
      // THE SUN, at every hour: the terrain's cloud shadows, ore glow and leaf translucency mean the sun,
      // so this is never the key's direction, which is the moon's at night.
      sunDirRef.current.copy(u.sunDir.value);
      u.uStar.value = m.stars;           // the script's stars (night 1, twilight 0.5), less the storm overlay
      u.uBlood.value = m.bloodMoon; // the pale moon turns into the huge red one
      u.uMoonDir.value.fromArray(m.moonDir); // the painted moon rides its own arc, where the moon key light comes from
      u.uTime.value = state.clock.elapsedTime; // cloud drift
      cloudTint(m, u.uCloudTint.value);                     // clouds take the mood, not a painted white
      // The sky-studio subject cards sit ~74 m under the cloud plane, where clouds loom behind the subject:
      // a declared reset for those cards only (the same call LightMotes makes), never an early return.
      u.uCloudCover.value = st.captureStudio ? 0 : 1;
      cloudCoverRef.current = u.uCloudCover.value; // the terrain's shadows obey the same cover
    }

    if (ambientRef.current) {
      ambientRef.current.color.copy(m.ambient);
      ambientRef.current.intensity = m.ambientIntensity;
    }
    if (sunRef.current) {
      // THE KEY LIGHT (render/keyLight.js): the sun by day, the moon by night, on the one directional light. Its
      // intensity fades to 0 at the horizon, so the direction swaps only under a dark key.
      sunRef.current.color.copy(m.keyColor);
      sunRef.current.intensity = m.keyIntensity;
      // THE MAP LIES ON THE PLAYER'S GROUND (render/shadowAim.js), whatever the ground's height: past its edge the world
      // reads as lit. The light stands up the key's direction from there, its shadow's stand up the direction held.
      aimShadow(aim, st.playerPosition, m.keyDir, shadowConfig.extent, mapW, cap);
      sunTarget.position.copy(aim.centre);
      shadowStand.position.copy(aim.centre).addScaledVector(aim.dir, SUN_DISTANCE);
      sunRef.current.position.fromArray(m.keyDir).normalize().multiplyScalar(SUN_DISTANCE).add(aim.centre);
      // SHADOW ON DEMAND. Capture renders it every frame, as before (the oracle is not this change's to move). In play,
      // a dynamic caster is any ECS mob, villager, ally or pickup, the boss, the beast form, or a held phantom block.
      // The camera is not one: nothing in the world scene rides it (the hands are in the viewmodel scene and cast no
      // shadow, render/viewmodel.js), and the frustum's following the player is the schedule's centre check.
      // Transient reads only.
      const sh = sunRef.current.shadow;
      const cascades = cascadesRef.current;
      if (cap) {
        sh.needsUpdate = true;
        if (cascades) for (const { shadow } of cascades.node.lights) if (shadow) shadow.needsUpdate = true;
      } else {
        const casters = shadowCasterEpoch();
        const dynamic = mobsQuery.entities.length > 0 || alliesQuery.entities.length > 0
          || lootQuery.entities.length > 0 || orbQuery.entities.length > 0
          || !!st.bossActive || !!st.beastFormActive || !!st.voidhandHeld || casters !== castersDrawnRef.current;
        // The cascades are fitted to the view, so a moved or turned camera is a reason to render them too; their
        // shadow matrices move only when they render, so a skipped frame samples the last maps where they were drawn.
        const frame = { now: performance.now(), aim, worldEpoch: shadowWorldEpoch(), dynamic };
        if (cascades) {
          const { node, views, schedules, due } = cascades;
          cascadesDue(schedules, (i) => { frame.dynamic = dynamic || !views[i].equals(camera.matrixWorld); return frame; }, due);
          for (const i of due) {
            views[i].copy(camera.matrixWorld);
            const { shadow } = node.lights[i] ?? {};
            if (shadow) shadow.needsUpdate = true;
          }
          if (due.length) sh.needsUpdate = true;
        } else if (shadowDue(shadowSched, frame)) sh.needsUpdate = true;
        if (sh.needsUpdate) castersDrawnRef.current = casters;
      }
    }
    setSkyLevel(m.hemiSky, m.hemiIntensity);
    if (hemiRef.current) {
      // Sky bounce (top) and ground bounce (bottom). STORM LIGHTNING (render/LightningDriver.jsx): the flash is sky
      // light, so it rides the hemisphere's sky term — as WHITE light added to it, not as intensity on the night sky's
      // blue, which never cleared the night grade (game/lightning.js hemiWithFlash). The whole world lights from above
      // for a beat, shadows unchanged. 0 outside a flash and under capture, where this writes exactly the mood.
      hemiWithFlash(hemiRef.current, m.hemiSky, m.hemiGround, m.hemiIntensity, lightningFlashRef.current, _flashColor);
      // The WebGL renderer has neither the sky's own light nor the tone curve that keeps dark colours: its shade fell to
      // black, most of all by night.
      if (!skyLit.current) hemiRef.current.intensity *= 2.3 - Math.min(1, skyFrameRef.current.daylight * 2);
    }
  });

  return (
    <>
      <mesh name="sky" ref={domeRef} geometry={domeGeo} material={domeMat} renderOrder={-1} frustumCulled={false} />
      <ambientLight ref={ambientRef} intensity={0.6} />
      <directionalLight name="sunlight"
        key={cascaded ? 'sun-cascades' : 'sun-one-map'}
        ref={sunRef}
        // PHASE C: THE SUN CASTS SHADOWS IN THE GATED FRAMES NOW.
        //
        // This was `castShadow={!isCaptureMode()}`, which is the single largest thing the visual oracle
        // could not see: every committed baseline depicted a world with NO sun shadows, so the shadow
        // camera bounds, the map size, the bias, the receiveShadow flags and every future regression in
        // any of them were invisible to a gate that photographs ten outdoor frames.
        //
        // AND IT IS THE ONE CONVERSION THAT THE 6% THRESHOLD CAN ACTUALLY RESOLVE. A 17-agent survey put
        // 41 suppression sites forward for conversion; the value pass refuted all but this one on the
        // grounds that their pixels sit under the gate — the entire QUESTS panel is 7.51% of the frame,
        // the whole spell-cast VFX ensemble 0.64%. Shadows move a large fraction of every outdoor frame,
        // so a regression that switches them off again goes red on its own, with no new assertion.
        //
        // Nothing about it is nondeterministic: the light FOLLOWS the player (2026-09-22) but the player's
        // capture position is itself deterministic and the offset/angle are constants, the shadow config is
        // derived from the quality tier that `enterCapture` pins to 'high', and the geometry casting
        // the shadows is the same terrain the frame already had to settle before it could be shot.
        castShadow
        // Initial placement only — the useFrame above keeps this on the player every frame. Left at the
        // historical constant so the very first frame before that runs is unchanged.
        position={[50, 100, 50]}
        intensity={1.5}
        shadow-mapSize={shadowConfig.mapSize}
        shadow-camera-left={shadowConfig.camera.left}
        shadow-camera-right={shadowConfig.camera.right}
        shadow-camera-top={shadowConfig.camera.top}
        shadow-camera-bottom={shadowConfig.camera.bottom}
        shadow-camera-near={shadowConfig.camera.near}
        shadow-camera-far={shadowConfig.camera.far}
      />
      <hemisphereLight ref={hemiRef} intensity={0.55} />
    </>
  );
}
