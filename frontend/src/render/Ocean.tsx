// The water. The WebGPU renderer draws render/WaterSurface.jsx, installed here before the Canvas mounts; what follows is
// the plain sea of the WebGL fallback, kept running and no more.
//
// W2 stylized tropical-toon ocean SURFACE — a real animated water plane that REPLACES the
// old voxel water tops (the mesher no longer emits water faces). A subdivided plane pinned at
// SEA_LEVEL, displaced by summed Gerstner waves in the VERTEX SHADER (oceanProfile.gerstnerGlsl) with analytic
// normals, a bright turquoise->teal toon palette, and the hour's light on it: lit foam, a sky Fresnel and the key
// light's glint (render/oceanLook.js), all under the fog. Capture-frozen time => byte-stable frames.
import React, { useRef, useMemo, useEffect, type ComponentType } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { SEA_LEVEL, gerstnerGlsl } from '../world/oceanProfile.ts';
import { sea, CALM_WAVES, SHOAL_WAVES, SHOAL_TO } from '../world/seaFace.ts';
import { readDepths, SPAN_M, RANGE_M, SHOAL_M } from '../world/seaDepth.ts';

// THE WAVES RUN ON THE GPU. Until 2026-09-22 this component displaced every vertex of the plane on the CPU
// every frame (~9,400 of them, ~14% of the frame budget by this file's own earlier measurement) and
// re-uploaded position, normal and foam. The vertex shader now calls a GLSL gerstnerWave() GENERATED from
// the same wave table as oceanProfile's JS functions (constants substituted by value; ocean-gpu-waves-gates
// interprets the text against them), so the surface is the tested one and the frame loop sets two uniforms.
const GERSTNER_GLSL = gerstnerGlsl(undefined, undefined, { cell: true });
import { isCaptureMode } from '../devtest/captureMode.ts';
import { waterVisibleNear } from '../world/oceanVisibility.js';
import { useGameStore } from '../store/useGameStore.jsx';
import { surfaceBlockAt, riverWaterWithin } from '../world/climate.js';
import { skyFrameRef } from './mood.js';
import { OCEAN_SURFACE, oceanLookUniforms, writeOceanLight, patchOceanFragment, nightOf } from './oceanLook.js';

// B8: surface world-Y sampler for the visibility gate (shares the terrain formula via climate.js).
const sampleSurfaceY = (x: number, z: number) => surfaceBlockAt(x, z).surfaceY;

// The sheet reaches out to the far field's near ring (world/farField.js FAR_OUTER), so a ship on open water never sees its
// edge. Its cells are a metre wide under the eye and widen outward, and each wave is left out where they grow too wide for it.
const REACH = 430;      // metres each way (re-centred under the camera each frame)
const SEG = 176;        // cells per axis
const NEAR_SHARE = 0.235; // of the sheet's half, how much an even grid would give the middle; the rest goes as the fourth power
const SEEN_AT = [90, 230, 390]; // metres off at which water is looked for before the sheet is drawn

function sheetGeometry() {
  const g = new THREE.PlaneGeometry(2, 2, SEG, SEG);
  const p = g.attributes.position, cell = new Float32Array(p.count);
  const spread = (u: number) => Math.sign(u) * REACH * (NEAR_SHARE * Math.abs(u) + (1 - NEAR_SHARE) * u ** 4);
  const wide = (u: number) => (REACH * 2 / SEG) * (NEAR_SHARE + 4 * (1 - NEAR_SHARE) * Math.abs(u) ** 3);
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getY(i);
    cell[i] = Math.max(wide(u), wide(v));
    p.setXY(i, spread(u), spread(v));
  }
  g.setAttribute('aCell', new THREE.BufferAttribute(cell, 1));
  return g;
}
const CAPTURE_TIME = 4.0; // frozen wave phase in capture (flattering mid-swell)

// The classic ocean material: three's standard material with the waves and the hour's light patched into its GLSL. Its
// uniforms are `userData.shader.uniforms`, which the frame loop writes.
//
// Tropical water. NOTE WHAT CHANGED AND WHY IT MATTERS: this used to set `vertexColors: true` and
// write the foam factor into the vertex COLOUR as (crest, crest, crest). three's standard chain does
// `diffuseColor.rgb *= vColor` (color_fragment.glsl.js), so away from a crest that colour is (0,0,0)
// and the entire diffuse term was being multiplied to BLACK. What reached the screen was almost
// purely `emissive`, which is not multiplied by vColor — which is exactly why the old comment could
// say the surface "reads vivid teal at ANY lighting angle". It was not toon shading. The ocean simply
// was not lit, so no lighting angle could change it.
//
// The vertex colour is gone (foam is computed in the vertex shader from the same waves) and the diffuse
// survives — so the sea takes the sun, the mood grade and the time of day like everything else does.
function makeOceanMaterial({ time }: { time: number }) {
  const mat = new THREE.MeshStandardMaterial({
    ...OCEAN_SURFACE, flatShading: false, transparent: true,
  });
  // The wave clock and the plane's world centre, read by the vertex shader, and the hour's light for the foam, the
  // sky Fresnel and the glint (render/oceanLook.js). The shader samples the waves at the UNDISPLACED grid point
  // (position is never written back), so nothing compounds frame to frame.
  const uniforms = { uTime: { value: time }, uCenter: { value: new THREE.Vector2() }, uCalm: { value: new THREE.Vector4(1e6, 1e6, 0, 1) }, ...oceanLookUniforms() };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    // The waves, on the GPU. The plane is rotated -90deg about X, so local (x, y) is world (x, -z): sample
    // at the world point, then map the displacement and the normal back into plane-local axes. The normal
    // is computed first because three includes beginnormal_vertex before begin_vertex.
    shader.vertexShader = `uniform float uTime;\nuniform vec2 uCenter;\nuniform vec4 uCalm;\nuniform sampler2D uDepth;\nattribute float aCell;\nvarying float vFoam;\nvarying vec3 vSea;\n${GERSTNER_GLSL}\n${shader.vertexShader}`
      .replace(
        '#include <beginnormal_vertex>',
        `vec2 gWp = uCenter + vec2(position.x, -position.y);
  vec3 gDisp; vec3 gNrm;
  gerstnerWave(gWp, uTime, aCell, gDisp, gNrm);
  float gDepth = texture2D(uDepth, gWp * ${(1 / SPAN_M).toFixed(9)}).r * ${RANGE_M.toFixed(1)} - ${SHOAL_M.toFixed(1)};
  float gSwell = mix(${CALM_WAVES.toFixed(4)}, 1.0, smoothstep(uCalm.z, uCalm.w, distance(gWp, uCalm.xy))) * mix(${SHOAL_WAVES.toFixed(4)}, 1.0, smoothstep(0.0, ${SHOAL_TO.toFixed(1)}, gDepth));
  gDisp *= gSwell;
  gNrm = normalize(vec3(gNrm.x * gSwell, gNrm.y, gNrm.z * gSwell));
  vec3 objectNormal = vec3(gNrm.x, -gNrm.z, gNrm.y);
  #ifdef USE_TANGENT
    vec3 objectTangent = vec3(tangent.xyz);
  #endif`
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = vec3(position.x + gDisp.x, position.y - gDisp.z, gDisp.y);
  // Foam where real foam is: on the crests AND on the steep faces. Height alone caps only the very top of
  // the swell; with Gerstner sharpening the crests, the steep leading face is where water actually breaks.
  float gCrest = smoothstep(0.85, 1.75, gDisp.y);
  float gSlope = smoothstep(0.05, 0.22, 1.0 - gNrm.y);
  vFoam = min(1.0, gCrest * 0.85 + gSlope * 0.5);
  vSea = vec3(gWp.x + gDisp.x, gWp.y + gDisp.z, gDisp.y);`
      );
    shader.fragmentShader = patchOceanFragment(shader.fragmentShader);
  };
  mat.userData.shader = { uniforms };
  return mat;
}

let Surface: ComponentType | null = null;
/** The component that draws the water in place of the plain sea: render/webgpuRenderer.js installs it before mount. */
export function setWaterSurface(component: typeof Surface) { Surface = component; }
/** @internal No game code calls it; only its tests do, to see what render/webgpuRenderer.js installed. */
export const waterSurface = () => Surface;

// UNDER THE SURFACE: the water between the eye and what it looks at is the scene's own fog, thick and sea-green, and a shell
// of the same colour where the fog has long closed, brighter overhead, in place of the sky. Both are what either renderer
// draws of itself, so there is no shader. render/WaterSurface.jsx has its own, better one (underwaterMaterial.js).
const MURK = new THREE.Color('#1C8CA3');
const MURK_DENSITY = 0.075;
const MURK_AT_NIGHT = 0.12;
const MURK_M = 60;
function murkShell() {
  const g = new THREE.SphereGeometry(MURK_M, 24, 16);
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill(1 + 1.1 * Math.max(0, p.getY(i) / MURK_M), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
}

export function Ocean() {
  return Surface ? <Surface /> : <PlainSea />;
}

function PlainSea() {
  const meshRef = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  const geo = useMemo(sheetGeometry, []);
  const seen = useRef({ x: Infinity, z: Infinity, any: false });
  const mat = useMemo(() => makeOceanMaterial({ time: CAPTURE_TIME }), []);
  const oceanUniforms = mat.userData.shader.uniforms;

  const murk = useMemo(murkShell, []);

  // prop-attached geometry + material are not auto-disposed by R3F -> dispose on unmount
  useEffect(() => () => { geo.dispose(); mat.dispose(); murk.geometry.dispose(); murk.material.dispose(); }, [geo, mat, murk]);

  useFrame((state) => {
    const mesh = meshRef.current; if (!mesh) return;
    murk.visible = !isCaptureMode() && useGameStore.getState().submerged;
    if (murk.visible) {
      const deep = Math.max(0, SEA_LEVEL - camera.position.y);
      murk.position.copy(camera.position);
      murk.material.color.copy(MURK).multiplyScalar((1 + (MURK_AT_NIGHT - 1) * nightOf(skyFrameRef.current)) * Math.exp(-0.035 * deep));
      // After Atmosphere's write, which is the way back to the air's fog on the first frame above the surface.
      const { fog } = state.scene;
      if (fog && 'density' in fog) { fog.color.copy(murk.material.color); fog.density = MURK_DENSITY; }
    }
    const cx = Math.round(camera.position.x), cz = Math.round(camera.position.z);
    // B8: the plane only COVERS so far around the camera, so skip its render (and, since 9860eaa9, its
    // vertex-shader wave pass — the CPU loop is gone) when no water, sea or river, is within reach — deep inland / inside an inland cave, where the plane
    // is fully buried under terrain (invisible) yet used to burn ~14% of the frame budget and render through
    // cave walls. Always on in capture so the visual baselines stay byte-identical (a live-play perf gate).
    const s = seen.current;
    if (Math.hypot(cx - s.x, cz - s.z) > 6) Object.assign(s, { x: cx, z: cz, any: SEEN_AT.some((m) => waterVisibleNear(cx, cz, sampleSurfaceY, riverWaterWithin, m)) });
    const visible = isCaptureMode() || s.any;
    mesh.visible = visible;
    if (!visible) return;
    writeOceanLight(oceanUniforms, skyFrameRef.current);
    oceanUniforms.uTime.value = isCaptureMode() ? CAPTURE_TIME : state.clock.elapsedTime;
    // snap the plane centre to the camera's XZ (so it always covers the view); keep it at SEA_LEVEL.
    mesh.position.set(cx, SEA_LEVEL, cz);
    oceanUniforms.uCenter.value.set(cx, cz);
    // What floats on the water reads the same clock and the same calm (world/seaFace.ts).
    sea.time = oceanUniforms.uTime.value;
    readDepths(cx, cz, isCaptureMode() ? 256 : 2);
    if (sea.calm.far > 0) oceanUniforms.uCalm.value.set(sea.calm.x, sea.calm.z, sea.calm.near, sea.calm.far);
  });

  return (
    <>
      <mesh ref={meshRef} geometry={geo} material={mat} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1} frustumCulled={false} />
      <primitive object={murk} visible={false} />
    </>
  );
}
