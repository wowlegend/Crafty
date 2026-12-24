import * as THREE from 'three';
import { LOOK } from './oreLook.ts';

// What ore is made of (oreShapes.ts): one material for every kind. A place's own numbers come with it: `iHit` how hard it was struck just now,
// 1 dying away, and where in its breath it is. A crystal is lit from inside: cloudy, brightest where the eye looks deep into it, darker and redder
// down to the rock it stands in, its edges worn. The rock has the light of the crystals. The classic renderer's here; WebGPU's is oreNodeMaterial.ts.

const time = { value: 0 };
const f = (v: number) => v.toFixed(4);
const PARTS = `
uniform float uOreTime;

varying vec3 vOre; varying vec2 vHit; varying vec3 vEdge; varying vec3 vOreAt; varying vec3 vOreWay; varying vec3 vOreEye;
float oreHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float oreNoise(vec3 x) {
  vec3 i = floor(x), w = fract(x); w = w * w * (3.0 - 2.0 * w);
  return mix(mix(mix(oreHash(i), oreHash(i + vec3(1, 0, 0)), w.x), mix(oreHash(i + vec3(0, 1, 0)), oreHash(i + vec3(1, 1, 0)), w.x), w.y),
    mix(mix(oreHash(i + vec3(0, 0, 1)), oreHash(i + vec3(1, 0, 1)), w.x), mix(oreHash(i + vec3(0, 1, 1)), oreHash(i + vec3(1, 1, 1)), w.x), w.y), w.z) * 2.0 - 1.0;
}
float oreGrain, oreFine, oreWorn, oreRock, oreCloud; vec3 oreTint, oreStone;`;
const LOOKS = `
oreRock = step(vOre.y, -0.5);
vec3 oreAt = vOreAt + vec3(vHit.y, vHit.y * 1.7, 0.0);
oreGrain = oreNoise(oreAt * ${f(LOOK.grain)}); oreFine = oreNoise(oreAt * ${f(LOOK.grain * 3.1)});
oreWorn = 1.0 - smoothstep(0.0, ${f(LOOK.edge)}, min(vEdge.x, min(vEdge.y, vEdge.z)) + oreFine * 0.006);
oreCloud = oreNoise((oreAt - normalize(vOreEye) * 0.16) * vec3(7.0, 2.6, 7.0)) * 0.5 + 0.5;
oreStone = vColor.rgb * (oreGrain * 0.5 + 0.72) * (oreFine * 0.35 + 1.0) + oreWorn * 0.05;
oreTint = vColor.rgb * (oreWorn * ${f(LOOK.pale)} * (vOre.z * 0.7 + 0.3) + 1.0) + vColor.r * oreWorn * 0.05;
diffuseColor.rgb = mix(oreTint * (oreCloud * 0.6 + 0.3), oreStone, oreRock);`;
const CARVED = `
float oreTurns = oreAt.y * ${f(LOOK.lines)}, oreLines = sin(oreTurns + oreGrain * 5.0) * (1.0 - smoothstep(0.4, 1.6, fwidth(oreTurns)));
float oreHeight = mix(oreLines * 0.0016 + oreFine * 0.0022, oreGrain * 0.03 + oreFine * 0.014, oreRock) - oreWorn * mix(0.004, 0.012, oreRock);
vec3 oreX = dFdx(-vViewPosition), oreY = dFdy(-vViewPosition), oreA = cross(oreY, normal), oreB = cross(normal, oreX);
float oreArea = dot(oreX, oreA);
normal = normalize(abs(oreArea) * normal - sign(oreArea) * (dFdx(oreHeight) * oreA + dFdy(oreHeight) * oreB));`;
const LIGHT = `
float oreFacing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
float oreDeep = oreCloud * oreCloud * oreCloud * ${f(LOOK.cloud)} + pow(oreFacing, 1.5) * ${f(LOOK.depth)} + oreWorn * ${f(LOOK.rim)} + pow(1.0 - oreFacing, 4.0) * 0.5;
float oreLit = (dot(normalize(vOreWay), normalize(vec3(-vOreAt.x, 0.55, -vOreAt.z))) * 0.5 + 0.5) * (oreGrain * 0.55 + 0.75) * (oreFine * 0.5 + 1.0);
vec3 oreInside = oreTint * mix(vec3(0.62, 0.3, 0.3), vec3(1.12, 1.02, 0.92), oreCloud) * smoothstep(-0.1, ${f(LOOK.sunk)}, vOre.z) * (vOre.x * oreDeep * (1.0 + 0.14 * sin(uOreTime * 1.4 + vHit.y)) + 0.03 + vHit.x * 0.8 * (vOre.z * 0.6 + 0.6));
totalEmissiveRadiance += mix(oreInside, oreStone * (vOre.x * oreLit * oreLit * 1.5 + vHit.x * 0.25), oreRock);`;

let make: () => THREE.Material = () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.envMapIntensity = 0.15;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uOreTime = time;
    shader.vertexShader = `attribute vec3 aOre;\nattribute vec3 aEdge;\nattribute vec2 iHit;\nvarying vec3 vOre; varying vec2 vHit; varying vec3 vEdge; varying vec3 vOreAt; varying vec3 vOreWay; varying vec3 vOreEye;\n${shader.vertexShader}`
      .replace('#include <project_vertex>', `#include <project_vertex>
vOre = aOre; vHit = iHit; vEdge = aEdge; vOreAt = position; vOreWay = normal;
vOreEye = (cameraPosition - (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz) * mat3(modelMatrix * instanceMatrix);`);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${PARTS}\nvoid main() {`)
      .replace('#include <color_fragment>', LOOKS)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(0.14, 0.34, fract(vHit.y * 7.1)) + max(vOre.y, 0.0) * 0.12 + abs(oreFine) * 0.12, 0.92, oreRock);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = max(vOre.y, 0.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${CARVED}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${LIGHT}`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= 0.12;');
  };
  return m;
};
/** The renderer that draws by nodes hands its own in (render/webgpuRenderer.ts). */
export const setOreMaterialFactory = (factory: () => THREE.Material) => { make = factory; };
export const createOreMaterial = () => make();
/** The clock the classic material breathes by. */
export const oreTime = time;
