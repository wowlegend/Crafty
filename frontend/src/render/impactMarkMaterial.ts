import * as THREE from 'three';

// The impact marks' material (render/ImpactPools.jsx): one instanced quad flat on the ground per mark or ring, its shape
// drawn from its uv. Apart from the pools so render/webgpuRenderer.js can install its node twin
// (render/impactMarkNodeMaterial.js) without pulling the spell chunk into its own. Per instance: `aMark` = (kind: 0 a
// ragged blot, 1 a ring; opacity; the ring's radius as a share of the half width; a seed for the blot's edge), and
// `aTint`, its linear colour. Every number that moves is written by the pools on the CPU, so the shader holds no clock.

const vertexShader = /* glsl */ `
  attribute vec4 aMark;
  attribute vec3 aTint;
  varying vec2 vUv;
  varying vec4 vMark;
  varying vec3 vTint;
  void main() {
    vUv = uv;
    vMark = aMark;
    vTint = aTint;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  varying vec4 vMark;
  varying vec3 vTint;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float d = length(p);
    float a;
    if (vMark.x < 0.5) {
      // A blot whose edge wanders with the angle, darker at its heart: a burn, not a decal stamp.
      float ang = atan(p.y, p.x);
      float edge = 0.78 + 0.12 * sin(ang * 5.0 + vMark.w * 6.283) + 0.06 * sin(ang * 11.0 + vMark.w * 17.0);
      a = (1.0 - smoothstep(edge - 0.25, edge, d)) * (0.55 + 0.45 * (1.0 - d));
    } else {
      a = 1.0 - smoothstep(0.0, 0.09, abs(d - vMark.z));
    }
    a *= vMark.y;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vTint, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** The marks' WebGL material: normal blend, no depth write, pulled toward the eye so the ground it lies on never
 *  shows through it. */
function makeClassicImpactMarkMaterial(): THREE.Material {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

// WebGPURenderer draws no ShaderMaterial: render/webgpuRenderer.js installs the node twin before the scene mounts.
let make = makeClassicImpactMarkMaterial;
export function setImpactMarkMaterialFactory(m: typeof make) { make = m; }
/** @internal No game code calls it; only its tests do, to see what render/webgpuRenderer.js installed. */
export const impactMarkMaterialFactory = () => make;
/** The marks' material from whichever factory is installed. */
export function makeImpactMarkMaterial() { return make(); }
