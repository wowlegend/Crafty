// The water: one sheet from under the eye to the horizon, for the sea, the lakes and the
// rivers alike (they share one level, world/oceanProfile.js SEA_LEVEL). It follows the eye; the waves, the depth and the
// shore are the world's (render/waterNodes.js). Costs one draw (50k triangles) above the surface and two copies of the picture
// for what is seen through it, two draws below it, and nothing where the land hides all of it (world/waterSight.ts).
import { realDelta } from '../game/worldClock.ts';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { NodeMaterial, UniformNode, WebGPURenderer } from 'three/webgpu';
import { helper } from '../utils/helpers.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { WATER_MAP_SIZE, WATER_NEAR_STEP, WATER_FAR_STEP, waterMapOrigin } from '../world/waterMap.ts';
import { WaterSight } from '../world/waterSight.ts';
import { getClimateSeed } from '../world/climate.ts';
import { lawOf } from '../world/law.ts';
import { sea } from '../world/seaFace.ts';
import { openWaterHere } from '../world/openWater.ts';
import { takeDepths } from '../world/seaDepth.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { mobsQuery, alliesQuery } from '../ecs/world.ts';
import { skyFrameRef } from './mood.ts';
import { skyWeather } from './skyWeather.ts';
import type { SkyFrame } from './mood.ts';
import { renderDistanceFor } from './tierGovernor.ts';
import { makeWarmUp } from './warmUp.ts';
import { WIND_CALM, WIND_STORM, wind } from './wind.ts';
import { clearIce } from './clearIce.ts';
import { water } from './waterNodes.ts';
import { createWakes, WAKE_MAX, type Stir } from './waterWakes.ts';
import { createWaterMaterial } from './waterMaterial.js';
import { createDepthsMaterial, createUndersideMaterial } from './underwaterMaterial.js';

/** Metres to the sheet's edge: just inside the camera's far plane, where it has long since become the sky's colour. */
const REACH = 2900;

/**
 * The sheet: rings round the eye whose spacing grows with distance, so a triangle covers about the same of the screen
 * wherever it lies, and coarser past the swell's reach.
 */
export function waterSheet(sectors = 160) {
  const radii = [0];
  const grow = 1 + (Math.PI * 2) / sectors;
  for (let r = 0.8; r < REACH; r = r < 18 ? r + 0.8 : r * (r < 420 ? grow : 1.25)) radii.push(r);
  radii.push(REACH);
  const position = new Float32Array(radii.length * sectors * 3);
  let v = 0;
  for (const r of radii) {
    for (let j = 0; j < sectors; j++) {
      const a = (j / sectors) * Math.PI * 2;
      position[v++] = Math.cos(a) * r; position[v++] = 0; position[v++] = Math.sin(a) * r;
    }
  }
  const index = new Uint32Array((radii.length - 1) * sectors * 6);
  let k = 0;
  for (let i = 0; i < radii.length - 1; i++) {
    for (let j = 0; j < sectors; j++) {
      const a = i * sectors + j, b = i * sectors + ((j + 1) % sectors), c = a + sectors, d = b + sectors;
      // The angle runs from +x to +z, clockwise from above, so this order faces the sky.
      index[k++] = a; index[k++] = b; index[k++] = c; index[k++] = b; index[k++] = d; index[k++] = c;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** A map is built again once the eye is this share of its half-width from its centre. */
const REBUILD_AT = 0.3;

type Level = 'near' | 'far';
/** What the worker sends back (world/waterMap.job.ts): its two pictures once, or a map. */
type Drawn = { ripples: Uint8Array<ArrayBuffer>; webs: Uint8Array<ArrayBuffer> }
  | { ripples?: undefined; level: Level; seed: number; originX: number; originZ: number; shape: Uint16Array<ArrayBuffer>; kind: Uint8Array<ArrayBuffer>; tops: Int16Array<ArrayBuffer> };
interface MapLevel { step: number; shape: THREE.DataTexture; kind?: THREE.DataTexture; origin: { value: THREE.Vector2 }; ready: { value: number } }
interface MapState { at: { seed: number; x: number; z: number } | null; asked: boolean }

/** Keeps the two maps round the eye. A build is asked of the worker; the one on screen stays until the new one is whole. */
function createMaps(sight: WaterSight): { follow(x: number, z: number): void; dispose(): void } {
  if (typeof Worker === 'undefined') return { follow() {}, dispose() {} };
  const worker = helper('waterMap');
  const levels: Record<Level, MapLevel> = {
    near: { step: WATER_NEAR_STEP, shape: water.nearShape, origin: water.nearOrigin, ready: water.nearReady },
    far: { step: WATER_FAR_STEP, shape: water.farShape, kind: water.farKind, origin: water.farOrigin, ready: water.farReady },
  };
  const state: Record<Level, MapState> = { near: { at: null, asked: false }, far: { at: null, asked: false } };
  worker.onmessage = ({ data }: MessageEvent<Drawn>) => {
    if (data.ripples) {
      water.ripples.image.data = data.ripples; water.webs.image.data = data.webs;
      water.ripples.needsUpdate = water.webs.needsUpdate = true;
      return;
    }
    const l = levels[data.level], s = state[data.level];
    s.asked = false;
    if (data.seed !== getClimateSeed()) return;
    s.at = { seed: data.seed, x: data.originX + (WATER_MAP_SIZE * l.step) / 2, z: data.originZ + (WATER_MAP_SIZE * l.step) / 2 };
    l.shape.image.data = data.shape; l.shape.needsUpdate = true;
    if (l.kind) { l.kind.image.data = data.kind; l.kind.needsUpdate = true; }
    l.origin.value.set(data.originX, data.originZ);
    l.ready.value = 1;
    const { seed, tops, originX, originZ } = data, ground = { seed, tops, originX, originZ, step: l.step };
    sight.take(data.level, ground);
    takeDepths(data.level, ground);
  };
  worker.postMessage({ tiles: true });
  return {
    follow(x: number, z: number) {
      const seed = getClimateSeed();
      for (const level in levels) {
        const l = levels[level as Level], s = state[level as Level];
        if (s.asked) continue;
        const slack = (WATER_MAP_SIZE * l.step * REBUILD_AT) / 2;
        if (s.at && s.at.seed === seed && Math.abs(x - s.at.x) < slack && Math.abs(z - s.at.z) < slack) continue;
        const o = waterMapOrigin(x, z, l.step);
        s.asked = true;
        worker.postMessage({ level, seed, step: l.step, originX: o.x, originZ: o.z });
      }
    },
    dispose() {
      worker.terminate();
      water.nearReady.value = water.farReady.value = 0;
      for (const level of ['near', 'far'] as const) { sight.take(level, null); takeDepths(level, null); }
    },
  };
}

const INV_PI = 1 / Math.PI;

/** Sun heights (the frame's sunDir y) between which the night comes over the water, whose cyan would keep all its chroma under a blue night sky:
 *  from just above the horizon, where the land's colour starts to fall, to the depth at which the land has lost its own. */
const NIGHT_SUN_Y = [0.05, -0.2] as const;
/** 0 by day, 1 once the sun is NIGHT_SUN_Y[1] below the horizon. */
function nightOf(frame: Pick<SkyFrame, 'sunDir'>) {
  const [a, b] = NIGHT_SUN_Y;
  const t = Math.min(1, Math.max(0, (frame.sunDir[1] - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The hour's light, from the frame Atmosphere published, as the water's shaders read it. */
export function writeWaterLight(frame: SkyFrame) {
  const up = Math.max(frame.keyDir[1], 0);
  water.sunLight.value.copy(frame.keyColor).multiplyScalar(frame.keyIntensity * Math.max(up, 0.12) * INV_PI);
  const s = water.skyLight.value.copy(frame.ambient).multiplyScalar(frame.ambientIntensity * INV_PI);
  const h = frame.hemiIntensity * INV_PI;
  s.r += frame.hemiSky.r * h; s.g += frame.hemiSky.g * h; s.b += frame.hemiSky.b * h;
  water.keyDir.value.fromArray(frame.keyDir);
  water.keyColor.value.copy(frame.keyColor).multiplyScalar(frame.keyIntensity * INV_PI);
  water.skyTop.value.copy(frame.skyTop); water.skyMid.value.copy(frame.skyMid); water.skyHorizon.value.copy(frame.skyHorizon);
  // Gone as the sun goes: between it and the moon this colour changes in one frame, under a light of no strength.
  water.glow.value.copy(frame.keyColor).multiplyScalar((frame.keyIsMoon ? 0.05 : 0.45) * Math.min(1, frame.keyIntensity));
  water.night.value = nightOf(frame);
  const blow = Math.min(1, Math.max(0, (wind.strength - WIND_CALM) / (WIND_STORM - WIND_CALM)));
  water.storm.value = Math.max(blow, frame.storm);
  water.rain.value = skyWeather.rain;
}

// What stirred the water this frame, reused.
const _stirs: Stir[] = Array.from({ length: WAKE_MAX }, () => [0, 0, 0, 0]);
/** Where each body was a frame ago, and how long till it may splash again. */
const _was = new WeakMap<object, { x: number; y: number; z: number; dry: number }>();
const PATCH = 24;
const UP = { x: 0, y: 1, z: 0 };

/** `y` is its feet. A hall under dry land may lie as low as the sea and holds none of it. */
function stir(n: number, key: object, x: number, y: number, z: number, delta: number, radius: number, eye: THREE.Vector3) {
  if (n >= WAKE_MAX || Math.abs(x - eye.x) > PATCH || Math.abs(z - eye.z) > PATCH || y > SEA_LEVEL + 0.35 || y < SEA_LEVEL - 2.2) return n;
  let p = _was.get(key);
  if (!p) { p = { x, y, z, dry: 0 }; _was.set(key, p); return n; }
  const moved = Math.hypot(x - p.x, (y - p.y) * 1.5, z - p.z);
  const fell = (p.y - y) / Math.max(delta, 1e-3);
  p.x = x; p.y = y; p.z = z;
  const speed = moved / Math.max(delta, 1e-3);
  const mid = y + 0.9;
  if (speed < 0.15 || speed > 60 || !openWaterHere(x, mid, z, (up) => !!GameMethods.castWorldRay?.({ x, y: mid, z }, UP, up))) return n;
  // Drops at a run, two or three times a second, and a crown of them on a fall. A swimmer below only rings the surface.
  p.dry -= delta;
  if (p.dry <= 0 && y > SEA_LEVEL - 1.5 && (speed > 2.6 || fell > 3)) {
    GameMethods.scatter?.splash(x, SEA_LEVEL, z, fell > 3 ? Math.min(2, fell * 0.22) : Math.min(1, speed * 0.12));
    p.dry = 0.32;
  }
  const s = _stirs[n];
  s[0] = x; s[1] = z; s[2] = radius; s[3] = Math.min(1.6, speed * 0.28);
  return n + 1;
}

/** Seconds with no water in sight before it is not drawn. */
const DRY_S = 0.5;
/** Its material follows the eye by `userData.centre` (render/waterMaterial.js waterVertex). */
type Sheet = THREE.Mesh<THREE.BufferGeometry, NodeMaterial & { userData: { centre: UniformNode<'vec2', THREE.Vector2> } }>;

export function WaterSurface() {
  const { camera, gl } = useThree();
  const tier = useGameStore((s) => s.qualityTier) || 'med';
  const sheet = useMemo(() => waterSheet(tier === 'low' ? 96 : 160), [tier]);
  const screen = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  const wakes = useMemo(() => createWakes(), []);
  // Under a winter that never ends there is no open water: what lies on it is ice (world/law.ts).
  const law = useGameStore((s) => lawOf(s.worldSeed)), frozen = law === 'winter', mirror = law === 'mirror';
  const top = useMemo(() => (frozen ? clearIce(null, { under: new THREE.Vector4(0, 0, 9, 0), cracks: new THREE.Vector4(), hole: 0 }, tier) : createWaterMaterial({ wakes, tier, mirror })), [wakes, tier, frozen, mirror]);
  const below = useMemo(() => createUndersideMaterial(), []);
  const depths = useMemo(() => createDepthsMaterial(), []);
  const maps = useRef<ReturnType<typeof createMaps> | null>(null);
  const topRef = useRef<Sheet>(null), belowRef = useRef<Sheet>(null), depthsRef = useRef<THREE.Mesh>(null);
  const player = useRef({}), warming = useMemo(() => makeWarmUp(), []), sight = useMemo(() => new WaterSight(), []), dry = useRef(0);

  useEffect(() => { maps.current = createMaps(sight); return () => { maps.current?.dispose(); maps.current = null; }; }, [sight]);
  useEffect(() => () => sheet.dispose(), [sheet]);
  useEffect(() => () => top.dispose(), [top]);
  useEffect(() => () => { screen.dispose(); wakes.dispose(); below.dispose(); depths.dispose(); }, [screen, wakes, below, depths]);

  useFrame((_, frameDelta) => {
    const delta = realDelta(frameDelta);
    const { x, y, z } = camera.position;
    maps.current?.follow(x, z);
    // What floats on the water rides these waves (world/seaFace.ts).
    sea.time = wind.time;
    sea.storm = water.storm.value;
    if (sea.calm.far > 0) water.calm.value.set(sea.calm.x, sea.calm.z, sea.calm.near, sea.calm.far);
    writeWaterLight(skyFrameRef.current);
    water.dither.value = (water.dither.value + 0.618034) % 1;
    water.loaded.value = renderDistanceFor(tier, useGameStore.getState().renderDistancePin) * 16;
    // As the body and the sound have it (player/footing.ts): a cave, a room on the sea bed and a storm's trough are dry.
    const under = y < SEA_LEVEL - 0.05 && useGameStore.getState().submerged;
    if (depthsRef.current) depthsRef.current.visible = under;
    water.under.value = under ? 1 : 0;
    // Once it is hidden it is left out a moment later, so that a view that sways by the edge of a hill does not have it come and go. Its program is built first.
    dry.current = warming() || sight.seen(camera as THREE.PerspectiveCamera, SEA_LEVEL) ? 0 : dry.current + delta;
    for (const [ref, on] of [[topRef, !under && dry.current < DRY_S], [belowRef, y < SEA_LEVEL + 0.6]] as const) {
      const m = ref.current;
      if (!m) continue;
      m.visible = on;
      if (!on) continue;
      m.position.set(x, SEA_LEVEL, z);
      m.material.userData.centre.value.set(x, z);
    }
    let n = 0;
    const body = useGameStore.getState().playerRigidBodyRef?.current;
    if (body) {
      const b = body.translation();
      n = stir(n, player.current, b.x, b.y - 0.9, b.z, delta, 0.42, camera.position);
    }
    for (const q of [mobsQuery, alliesQuery]) {
      for (const e of q) n = stir(n, e, e.position.x, e.position.y, e.position.z, delta, 0.5, camera.position);
    }
    if (tier !== 'low') wakes.advance(gl as unknown as WebGPURenderer /* nothing else mounts this */, Math.min(delta, 0.1), x, z, _stirs, n);
    else wakes.on.value = 0; // the plain water reads the patch too, and nothing would move or clear what is on it
  });

  return (
    <>
      <mesh name="depths" ref={depthsRef} geometry={screen} material={depths} renderOrder={0.9} frustumCulled={false} visible={false} />
      <mesh name="water" ref={topRef} geometry={sheet} material={top} renderOrder={1} frustumCulled={false} />
      <mesh name="water-underside" ref={belowRef} geometry={sheet} material={below} renderOrder={1} frustumCulled={false} visible={false} />
    </>
  );
}
