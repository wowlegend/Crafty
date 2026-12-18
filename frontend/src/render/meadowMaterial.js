import * as THREE from 'three';
import { meadowDensityGLSL } from './meadowShape.js';
import { BEND_SLOTS, INACTIVE as BEND_IDLE } from '../game/grassBend.js';

// The meadow's material under the WebGL renderer (render/meadowNodeMaterial.js is its twin for WebGPU). Each instance is a
// clump: `meadowOrigin` (its world foot, and its layer in w) and `meadowTint`. The mesh draws at the world origin, so the
// vertex stage turns, scales and sways the clump and adds its foot.
//
// Shared constants, so the two twins and their gates read one set: the base colour, the bend sources, and the wind.
export const MEADOW_COLOR = '#5E8A3E';
export { BEND_SLOTS, BEND_IDLE };
export const BEND_RADIUS = 2.2;
/** A bend slot left unused sits at BEND_IDLE (game/grassBend.js); the shaders skip a slot above BEND_IDLE_Y. */
export const BEND_IDLE_Y = 9990;
/** Clump heights in metres, short to tall. */
export const CLUMP_MIN = 0.38;
export const CLUMP_MAX = 0.74;
/** The wind: the direction gusts roll in, their wavelength in metres, and how fast they cross the field. */
export const WIND_DIR = [0.8, 0.6];
export const GUST_WAVELENGTH = 30;
export const GUST_SPEED = 1.7;
/** Root and tip multipliers of the base colour: the root sits in its neighbours' shade, the tip catches the sun. */
export const ROOT_SHADE = [0.46, 0.5, 0.42];
export const TIP_SHADE = [1.14, 1.12, 0.9];
/** How far a blade's lit normal turns toward world up: a clump is a volume whose mean normal points up. */
export const UP_BEND = 0.75;

const f = (v) => (Number.isInteger(v) ? `${v}.0` : String(v));
const v3 = (a) => `vec3(${a.map(f).join(', ')})`;

/** After beginnormal_vertex: the clump's hashes and its turn, which the normal takes before the position does. */
export const meadowSetupGLSL = `
    vec3 o = meadowOrigin.xyz;
    vec2 ip = mod(o.xz, 128.0);
    float h1 = fract(sin(dot(ip, vec2(12.9898, 78.233))) * 43758.5453);
    float h2 = fract(sin(dot(ip, vec2(39.3468, 11.135))) * 24634.6345);
    float yaw = h1 * 6.2831853;
    float cy = cos(yaw), sy = sin(yaw);
    objectNormal = vec3(objectNormal.x * cy - objectNormal.z * sy, objectNormal.y, objectNormal.x * sy + objectNormal.z * cy);
`;

/** After begin_vertex: the clump grown, turned, swayed, bent and stood on its foot. */
export const meadowVertexGLSL = `
    float grow = clamp(meadowDensity(distance(cameraPosition.xz, o.xz), meadowFade) * meadowFade.x - meadowOrigin.w, 0.0, 1.0);
    float clumpH = mix(${f(CLUMP_MIN)}, ${f(CLUMP_MAX)}, h2) * grow;
    vec3 p = vec3(position.x * cy - position.z * sy, position.y, position.x * sy + position.z * cy) * clumpH;
    vec2 wdir = normalize(vec2(${f(WIND_DIR[0])}, ${f(WIND_DIR[1])}));
    float gust = sin(dot(o.xz, wdir) * ${f(6.2831853 / GUST_WAVELENGTH)} - time * ${f(GUST_SPEED)}) * 0.5 + 0.5;
    gust *= gust;
    float flutter = sin(time * 3.1 + h1 * 6.2831853) * 0.5 + sin(time * 1.3 + h2 * 6.2831853) * 0.5;
    float bend = bladeT * bladeT;
    vec2 sway = wdir * (0.12 + 0.38 * gust) + vec2(-wdir.y, wdir.x) * flutter * 0.08;
    vec3 push = vec3(0.0);
    for (int i = 0; i < ${BEND_SLOTS}; i++) {
      vec3 src = entityPositions[i];
      if (src.y > ${f(BEND_IDLE_Y)}) continue;
      vec3 diff = o - src;
      float dist = length(diff);
      if (dist < ${f(BEND_RADIUS)}) {
        float force = (${f(BEND_RADIUS)} - dist) / ${f(BEND_RADIUS)};
        vec2 dir = length(diff.xz) < 0.01 ? vec2(1.0, 0.0) : normalize(diff.xz);
        push += vec3(dir.x * 0.7, -0.25, dir.y * 0.7) * force * force;
      }
    }
    p.xz += (sway * clumpH + push.xz) * bend;
    p.y += push.y * bend * clumpH;
    transformed = o + p;
    vMeadowTint = meadowTint * mix(${v3(ROOT_SHADE)}, ${v3(TIP_SHADE)}, bladeT);
`;

/** The WebGL meadow material: a lit, double-sided Lambert with the clump's placement, wind and bend in its vertex stage. */
export function createMeadowMaterial() {
  const material = new THREE.MeshLambertMaterial({ color: MEADOW_COLOR, side: THREE.DoubleSide });
  const uniforms = {
    time: { value: 0 },
    entityPositions: { value: Array.from({ length: BEND_SLOTS }, () => new THREE.Vector3(BEND_IDLE, BEND_IDLE, BEND_IDLE)) },
    meadowFade: { value: new THREE.Vector3(1, 0, 1) },
  };
  // three stringifies onBeforeCompile on every program lookup unless the key is pinned.
  material.customProgramCacheKey = () => 'meadow';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      uniform float time;
      uniform vec3 entityPositions[${BEND_SLOTS}];
      uniform vec3 meadowFade;
      attribute vec4 meadowOrigin;
      attribute vec3 meadowTint;
      attribute float bladeT;
      varying vec3 vMeadowTint;
      ${meadowDensityGLSL}
      ${shader.vertexShader}`
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${meadowSetupGLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${meadowVertexGLSL}`);
    shader.fragmentShader = `varying vec3 vMeadowTint;\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', '#include <color_fragment>\n    diffuseColor.rgb *= vMeadowTint;')
      // `normal` is in view space here, so world up goes through viewMatrix.
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
    normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), ${f(UP_BEND)}));`);
  };
  material.userData.shader = { uniforms };
  material.name = 'meadow';
  return material;
}
