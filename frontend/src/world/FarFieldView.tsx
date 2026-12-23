// FarFieldView.tsx — draws the far horizon (world/farField.js): land and sea beyond the loaded chunks, out to
// FAR_OUTER, from the same column sampler the game already uses. Spec:
// docs/superpowers/specs/2026-09-22-crafty-far-horizon-design.md.
//
// ONE mesh, lit and fogged like the terrain (sun, ambient, fog, the height-fog patch) and treated by the SAME
// generated lines as the terrain: the danger-mood grade (render/landGrade.js), the cloud shadows
// (render/cloudField.js) and the aerial haze (render/aerialPerspective.js) — so where the loaded terrain meets
// it there is no change of treatment to read as a seam, least of all in the boss fight (QUEUE R3.7).
// Its water alone also takes the near sea's night (world/farWater.js), so the far sea fades as the near one does.
// Vertex colours with smooth normals (farField.js ringNormals), so far hills shade like the smooth near ground; no
// textures at 400 m. TWO rings (World W1): the near ring to FAR_OUTER, and
// the horizon ring from there to HORIZON_OUTER (2.6 km), where the wild lands' ranges stand over the haze.
//
// HOLE-PUNCHED by the loaded chunks (QUEUE R3.9): the ring sits at the true surface and its fragment shader
// discards over every chunk Terrain has on screen (world/loadedChunks.js), read as a 64x64 R8 mask around the
// player. So real terrain and its impostor never overlap, and there is no sink to get wrong.
//
// Rebuilt ONLY when the player crosses a FAR_RECENTRE cell (HORIZON_RECENTRE for the horizon ring; snapCentre), never
// per frame — the geometry is a pure function of that cell, so a ring does not swim and a capture (pinned player)
// settles to one picture. A rebuild runs a few rows a frame into back buffers and is published whole (stepRing), so it
// never costs one frame the whole sampling; the index is built once (QUEUE R3.10). The mask is rebuilt only when the
// loaded set's version or the player's chunk changes.
// Game-Loop-Isolation: the player position is a transient read in useFrame, never a subscription.
import { useMemo, useRef, useEffect, type ComponentType } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.jsx';
import { farSurfaceAt } from './climate.ts';
import { FarIsles } from '../sea/FarIslesView.tsx';
import { sharedVoxelTextures } from './proceduralTextures.ts';
import { TERRAIN_SURFACE } from './terrainSurface.ts';
import {
  farFieldVertexSteps, farFieldIndex, farInnerRadius, seamRadius, snapCentre, layerMeanLinear, FAR_OUTER, FAR_RINGS, FAR_SECTORS,
  FAR_SKIRT, HORIZON_OUTER, HORIZON_RECENTRE, HORIZON_RINGS, HORIZON_SECTORS, horizonInnerRadius,
  type FarSurface, type LayerMeans, type RingArrays,
} from './farField.ts';
import { travelPose } from '../travel/travel.ts';
import { LOADED_MASK_SIZE, buildLoadedMask, loadedMaskGlsl, loadedChunkSet, loadedChunksVersion, chunkOf } from './loadedChunks.ts';
import { aerialGlsl } from '../render/aerialPerspective.js';
import { landGradeGlsl } from '../render/landGrade.js';
import { cloudShadowGlsl } from '../render/cloudField.js';
import { moodRef, skyFrameRef, sunDirRef, cloudCoverRef } from '../render/mood.js';
import { farWaterNightGlsl } from './farWater.ts';

const AERIAL_GLSL = aerialGlsl();
const LAND_GRADE_GLSL = landGradeGlsl();
const CLOUD_SHADOW_GLSL = cloudShadowGlsl();
const LOADED_MASK_GLSL = loadedMaskGlsl();
const FAR_WATER_NIGHT_GLSL = farWaterNightGlsl();

// The horizon ring (farField.js HORIZON_*) is the same material with another hole: not the loaded chunks (it lies past
// them all) but the disk the near ring covers, round the near ring's centre, so the two rings never draw the same land.
/** @internal Exported for the tests, which read its shader. */
export function makeFarMaterial(maskTex: THREE.Texture, maskOrigin: THREE.Vector2, hole: THREE.Vector3 | null = null) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: TERRAIN_SURFACE.metalness });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.skyHorizon = { value: new THREE.Color(0.6, 0.75, 0.9) };
    shader.uniforms.mood = { value: moodRef.current };
    shader.uniforms.uTime = { value: 0 };
    shader.uniforms.uSunDir = { value: sunDirRef.current.clone() };
    shader.uniforms.uCloudCover = { value: cloudCoverRef.current };
    shader.uniforms.uLoadedMask = { value: maskTex };
    shader.uniforms.uMaskOrigin = { value: maskOrigin };
    if (hole) shader.uniforms.uHole = { value: hole }; // xy the near ring's centre, z its radius
    shader.vertexShader = 'varying vec3 vWorldPos;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
    );
    shader.fragmentShader = [
      'uniform vec3 skyHorizon;',
      'uniform float mood;',
      'uniform sampler2D uLoadedMask;',
      'uniform vec2 uMaskOrigin;',
      hole ? 'uniform vec3 uHole;' : '',
      'varying vec3 vWorldPos;',
      CLOUD_SHADOW_GLSL.decl,
      shader.fragmentShader,
    ].join('\n')
      .replace(
        '#include <clipping_planes_fragment>',
        hole
          ? `#include <clipping_planes_fragment>
        if (distance(vWorldPos.xz, uHole.xy) < uHole.z) discard;`
          : `#include <clipping_planes_fragment>
        ${LOADED_MASK_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${LAND_GRADE_GLSL}
        ${FAR_WATER_NIGHT_GLSL}`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        ${CLOUD_SHADOW_GLSL.apply}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        ${AERIAL_GLSL}`,
      );
    mat.userData.shader = shader;
  };
  return mat;
}

type FarView = ComponentType<{ renderDistance: number }>;
// What draws the far land under WebGPU (world/FarLand.jsx), which render/webgpuRenderer.js installs before the Canvas
// mounts; null under WebGL, which draws the rings of this file.
let FarLand: FarView | null = null;
export function setFarLandComponent(Component: FarView | null) {
  FarLand = Component;
}
/** @internal No game code calls it; only its tests do, to see what render/webgpuRenderer.js installed. */
export const farLandComponent = () => FarLand;

// What a frame gives each ring's rebuild, in rows and in milliseconds, whichever ends first: a rebuild (once per 256 m
// walked for the horizon) spreads over some tens of frames and never lands in one.
const HORIZON_ROWS_PER_FRAME = 7;
const NEAR_ROWS_PER_FRAME = 10;
const REBUILD_MS = 1.5;
const HOLE_OVERLAP = 34; // metres

/** @internal Exported for tests/gates/far-field-gates.test.js, which reads the index and the normals the mesh draws. */
export function ringGeometry(rings: number, sectors: number, skirt: number) {
  const rows = skirt > 0 ? rings + 1 : rings;
  const g = new THREE.BufferGeometry();
  const n = rows * sectors * 3;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n), 3));
  g.setIndex(new THREE.BufferAttribute(farFieldIndex(rings, sectors, skirt), 1));
  g.setDrawRange(0, 0); // nothing to draw until the first build
  // Back buffers the rows are built into over several frames; copied to the GPU arrays only when the ring is whole,
  // so a half-built ring is never drawn.
  g.userData.back = { positions: new Float32Array(n), colors: new Float32Array(n), normals: new Float32Array(n) } satisfies RingArrays;
  return g;
}

interface RingAt { cx: number; cz: number; r0: number }
/** A ring's fixed measures, and where its build stands: `shown` the ring on the GPU, `next` the one being built. */
interface RingJob {
  rings: number; sectors: number; skirt: number; r1: number; means: LayerMeans;
  sample(x: number, z: number): FarSurface;
  rowsPerFrame: number; ms?: number; seam?: number;
  onPublish?(cx: number, cz: number): void;
  steps?: ReturnType<typeof farFieldVertexSteps> | null; shown?: RingAt | null; next?: RingAt | null;
}
/**
 * One step of a ring's rebuild, called every frame: starts a build when (cx, cz, r0) names a ring the job is neither
 * showing nor building, runs up to `job.rowsPerFrame` rows of it for up to `job.ms`, and when the last row is done publishes the ring and calls
 * `job.onPublish(cx, cz)` with the centre it was built for. Nothing is allocated on a frame that starts no build.
 */
/** @internal Exported for tests/gates/far-field-gates.test.js, which runs a build to its publish. */
export function stepRing(job: RingJob, geo: THREE.BufferGeometry, cx: number, cz: number, r0: number) {
  const showing = job.shown && job.shown.cx === cx && job.shown.cz === cz && job.shown.r0 === r0;
  const building = job.next && job.next.cx === cx && job.next.cz === cz && job.next.r0 === r0;
  if (!showing && !building) {
    job.next = { cx, cz, r0 };
    job.steps = farFieldVertexSteps({
      cx, cz, r0, r1: job.r1, rings: job.rings, sectors: job.sectors, skirt: job.skirt, seam: job.seam, sample: job.sample, means: job.means,
      out: geo.userData.back,
    });
  }
  if (!job.steps) return;
  const until = performance.now() + (job.ms ?? Infinity);
  for (let k = 0; k < job.rowsPerFrame; k++) {
    if (!job.steps.next().done) {
      if (performance.now() > until) return;
      continue;
    }
    const shown = job.next as RingAt; // named when these steps began
    job.steps = null;
    job.shown = shown;
    job.next = null;
    const { back } = geo.userData;
    const position = geo.getAttribute('position'), color = geo.getAttribute('color'), normal = geo.getAttribute('normal');
    position.array.set(back.positions);
    color.array.set(back.colors);
    normal.array.set(back.normals); // built with the rows (farField.js ringNormals), so no computeVertexNormals here
    position.needsUpdate = true;
    color.needsUpdate = true;
    normal.needsUpdate = true;
    geo.setDrawRange(0, Infinity);
    geo.boundingSphere ??= new THREE.Sphere(new THREE.Vector3(), job.r1); // what three sorts by; it is never culled
    geo.boundingSphere.center.set(shown.cx, 0, shown.cz);
    job.onPublish?.(shown.cx, shown.cz);
    return;
  }
}

export function FarField({ renderDistance }: { renderDistance: number }) {
  return FarLand ? <FarLand renderDistance={renderDistance} /> : <FarRings renderDistance={renderDistance} />;
}

function FarRings({ renderDistance }: { renderDistance: number }) {
  const means = useMemo(() => layerMeanLinear(sharedVoxelTextures()), []);
  const geo = useMemo(() => ringGeometry(FAR_RINGS, FAR_SECTORS, FAR_SKIRT), []);
  const horizonGeo = useMemo(() => ringGeometry(HORIZON_RINGS, HORIZON_SECTORS, 0), []);
  const mask = useMemo(() => {
    const data = new Uint8Array(LOADED_MASK_SIZE * LOADED_MASK_SIZE);
    const tex = new THREE.DataTexture(data, LOADED_MASK_SIZE, LOADED_MASK_SIZE, THREE.RedFormat, THREE.UnsignedByteType);
    tex.needsUpdate = true;
    return { data, tex, origin: new THREE.Vector2() };
  }, []);
  // The hole the horizon ring leaves for the near ring: the near ring's centre and its outer radius, less HOLE_OVERLAP. On a
  // steep coast the coarser horizon ring stands over the near ring's edge, and with a hole cut at that edge the sky showed
  // under it, in white slits along the shore; with the overlap what shows there is the near ring's own land. Set from the near ring the GPU holds, so the hole
  // moves exactly when that ring does.
  const hole = useMemo(() => new THREE.Vector3(0, 0, 0), []);
  const mat = useMemo(() => makeFarMaterial(mask.tex, mask.origin), [mask]);
  const horizonMat = useMemo(() => makeFarMaterial(mask.tex, mask.origin, hole), [mask, hole]);
  const jobs = useRef<{ near: RingJob; horizon: RingJob } | null>(null);
  jobs.current ??= {
    near: {
      rings: FAR_RINGS, sectors: FAR_SECTORS, skirt: FAR_SKIRT, r1: FAR_OUTER, sample: farSurfaceAt, means,
      rowsPerFrame: NEAR_ROWS_PER_FRAME, ms: REBUILD_MS, onPublish: (cx, cz) => hole.set(cx, cz, FAR_OUTER - HOLE_OVERLAP),
    },
    horizon: {
      rings: HORIZON_RINGS, sectors: HORIZON_SECTORS, skirt: 0, r1: HORIZON_OUTER, sample: farSurfaceAt, means,
      rowsPerFrame: HORIZON_ROWS_PER_FRAME, ms: REBUILD_MS,
    },
  };
  const { near, horizon } = jobs.current;
  const maskFor = useRef<string | null>(null); // `${version},${chunkX},${chunkZ}` of the mask on the GPU
  useEffect(() => () => {
    geo.dispose(); horizonGeo.dispose(); mat.dispose(); horizonMat.dispose(); mask.tex.dispose();
  }, [geo, horizonGeo, mat, horizonMat, mask]);

  useFrame((state) => {
    for (const m of [mat, horizonMat]) {
      const shader = m.userData.shader;
      if (!shader) continue;
      // The published sky frame's horizon, not a no-cycle re-sample (the noon horizon).
      shader.uniforms.skyHorizon.value.copy(skyFrameRef.current.skyHorizon);
      shader.uniforms.mood.value = moodRef.current;
      shader.uniforms.uTime.value = state.clock.elapsedTime;
      shader.uniforms.uSunDir.value.copy(sunDirRef.current);
      shader.uniforms.uCloudCover.value = cloudCoverRef.current;
    }

    const p = useGameStore.getState().playerPosition;
    if (!p) return;

    const pcx = chunkOf(p.x), pcz = chunkOf(p.z);
    const mkey = `${loadedChunksVersion()},${pcx},${pcz}`;
    if (maskFor.current !== mkey) {
      maskFor.current = mkey;
      const m = buildLoadedMask(loadedChunkSet(), pcx, pcz, LOADED_MASK_SIZE, mask.data);
      mask.origin.set(m.originX, m.originZ);
      mask.tex.needsUpdate = true;
    }

    const c = snapCentre(p.x, p.z);
    // In flight the land is asked for ahead of the player (travel.js travelLead), so its edge reaches a chunk further.
    near.seam = seamRadius(renderDistance + (travelPose.mode ? 1 : 0));
    stepRing(near, geo, c.x, c.z, farInnerRadius(renderDistance));
    const h = snapCentre(p.x, p.z, HORIZON_RECENTRE);
    stepRing(horizon, horizonGeo, h.x, h.z, horizonInnerRadius());
  });

  return (
    <>
      <mesh name="far-field" matrixAutoUpdate={false} geometry={geo} material={mat} frustumCulled={false} castShadow={false} />
      <mesh name="far-horizon" matrixAutoUpdate={false} geometry={horizonGeo} material={horizonMat} frustumCulled={false} castShadow={false} />
      <FarIsles material={mat} means={means} />
    </>
  );
}
