import * as THREE from 'three';

// The sword ribbon trail's material (render/playerRender.jsx ProceduralRibbonTrail), apart from the player's module so
// render/webgpuRenderer.js can install its node twin without pulling the player into its chunk.

/** The ribbon's WebGL material: additive, fading along the trail and feathered across it, a hot white core. */
function makeClassicRibbonMaterial(color: THREE.Color): THREE.Material {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        // Linear trail length fade (U axis)
        float alpha = vUv.x * 0.45;
        // Soft feathered edges along width (V axis) via sine curve
        alpha *= sin(vUv.y * 3.14159265);
        // Glowing hot core center highlight
        vec3 finalColor = mix(vec3(1.0), uColor, 1.0 - sin(vUv.y * 3.14159265));
        gl_FragColor = vec4(finalColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
}

// WebGPURenderer draws no ShaderMaterial: render/webgpuRenderer.js installs the node twin
// (render/ribbonNodeMaterial.js) before the scene mounts.
let make = makeClassicRibbonMaterial;
export function setRibbonMaterialFactory(m: typeof make) { make = m; }
/** @internal No game code calls it; only its tests do, to see what render/webgpuRenderer.js installed. */
export const ribbonMaterialFactory = () => make;
/** The sword ribbon's material in the weapon colour `color`, from whichever factory is installed. */
export function makeRibbonMaterial(color: THREE.Color) { return make(color); }
