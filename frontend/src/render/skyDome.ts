// The sky dome: a 3-stop gradient (horizon -> mid -> top), sun glow, twilight stars + moon, and clouds.
//
// Its own module (it was inline in Atmosphere.jsx) because Atmosphere.jsx cannot be imported under node, so
// nothing could drive the shader it builds: the material is pure and a test can read its uniforms and the
// GLSL it generates. Atmosphere owns the per-frame writes.
import * as THREE from 'three';
import { cloudGlsl } from './cloudField.ts';
import { MOON_NOON } from './keyLight.ts';

/**
 * THE BLOOD MOON, in the numbers both domes paint it by (the node twin is render/skyDomeNodeMaterial.js). Colours are
 * linear light. `sinR` is the disc's radius, 8 degrees, two and three quarter times the pale moon's. The face runs from
 * `hot` at its upper left to `deep` at its lower right, as an eclipsed moon's does, with darker seas, and only its hot
 * edge clears the bloom's threshold: a disc that bloomed all over would be a lamp with no face. `ember` is the light
 * along the horizon, strongest under the moon, and `halo` the glow round it.
 */
export const BLOOD_MOON = {
  sinR: Math.sin((8 * Math.PI) / 180),
  hot: [1.4, 0.14, 0.08],
  deep: [0.5, 0.022, 0.03],
  sea: [0.24, 0.16, 0.4], // a sea's share of the light round it: darker, and colder
  ember: [0.52, 0.045, 0.02],
  halo: [0.7, 0.045, 0.04],
  clear: 0.7, // how much of the cloud in front of it is held back
} as const;

// A 3-stop gradient skydome (horizon -> mid -> top) + soft sun glow. Always drawn
// behind everything (depthTest/Write off, renderOrder -1, fog off) and follows the
// camera so the sky reads as infinite. Colours are mood-driven (set each frame).
const f = (n: number) => n.toFixed(5);
const v3 = (name: 'hot' | 'deep' | 'sea' | 'ember' | 'halo') => `vec3(${BLOOD_MOON[name].map(f).join(', ')})`;
// The blood moon in place of the pale one: the ember along the horizon under it, its halo, and a huge painted face with
// ragged seas and one crater. The disc is cut at the horizon, so it rises out of the land.
const BLOOD_GLSL = `
float moonClear = 0.0;
float moonLit = 0.0;
if (uBlood > 0.001) {
 vec3 dir = normalize(vDir);
 vec3 m = normalize(uMoonDir);
 float near = max(dot(dir, m), 0.0);
 float side = 0.5 + 0.5 * dot(normalize(dir.xz + vec2(1e-5)), normalize(m.xz));
 float risen = smoothstep(-0.12, 0.06, m.y);
 col += ${v3('ember')} * (exp(-abs(h) * 8.0) * pow(side, 3.0) * uBlood);
 moonLit = pow(near, 12.0) * risen * uBlood;
 col += ${v3('halo')} * (moonLit * 0.30 + pow(near, 80.0) * 0.55 * risen * uBlood);
 vec3 right = normalize(cross(m, vec3(0.0, 1.0, 0.0)));
 vec2 p = vec2(dot(dir, right), dot(dir, cross(right, m))) / ${f(BLOOD_MOON.sinR)};
 float r = length(p);
 float disc = (1.0 - smoothstep(0.985, 1.012, r)) * step(0.5, near) * smoothstep(-0.03, 0.0, h) * smoothstep(0.0, 0.45, uBlood);
 float slope = clamp(0.5 + 0.5 * dot(p, vec2(-0.55, 0.83)), 0.0, 1.0);
 vec3 face = mix(${v3('deep')}, ${v3('hot')}, slope * slope);
 vec2 q = p * 1.25 + 0.7 * vec2(cfNoise(p * 2.2 + vec2(3.1)), cfNoise(p * 2.2 + vec2(19.4)));
 float sea = smoothstep(0.44, 0.60, cloudNoise(q * 1.35 + vec2(15.5, 12.5)) + 0.10 * p.y);
 float crater = length(p - vec2(0.16, -0.60));
 face *= mix(vec3(1.0), ${v3('sea')}, sea) * (0.74 + 0.52 * cloudNoise(p * 6.0 + vec2(3.0)));
 face += ${v3('hot')} * (smoothstep(0.86, 1.0, r) * slope * 0.5 + 0.35 * exp(-crater * crater * 45.0));
 col = mix(col, face, disc);
 moonClear = (1.0 - smoothstep(0.9, 1.9, r)) * step(0.5, near) * uBlood;
}
`;

/** What Atmosphere writes each frame, by the same names whichever dome is installed. */
export interface DomeUniforms {
  topColor: { value: THREE.Color }; midColor: { value: THREE.Color }; horizonColor: { value: THREE.Color }; sunColor: { value: THREE.Color };
  sunDir: { value: THREE.Vector3 }; uMoonDir: { value: THREE.Vector3 }; uCloudTint: { value: THREE.Color };
  uStar: { value: number }; uTime: { value: number }; uBlood: { value: number }; uCloudCover: { value: number };
}
type DomeMaterial = THREE.Material & { uniforms: DomeUniforms };

function makeClassicSkyDome(): DomeMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: {
      topColor: { value: new THREE.Color('#2E4A7A') },
      midColor: { value: new THREE.Color('#6FB7C9') },
      horizonColor: { value: new THREE.Color('#FFD9A0') },
      sunColor: { value: new THREE.Color('#FFE9B0') },
      sunDir: { value: new THREE.Vector3(0.3, 0.6, 0.3) },
      uStar: { value: 0 }, // star/moon layer intensity: the sky frame's `stars` (night 1, twilight 0.5, day and boss 0)
      // The painted moon's direction: the sky frame's `moonDir` (render/keyLight.js), so the disc sits where the moon
      // key light comes from. Starts at the moon's own noon.
      uMoonDir: { value: new THREE.Vector3(...MOON_NOON).normalize() },
      uTime: { value: 0 }, // cloud drift clock — fed from the scene's clock
      uCloudTint: { value: new THREE.Color(1, 1, 1) }, // cloud colour, from the mood (cloudField.cloudTint)
      uBlood: { value: 0 }, // 0..1, the red moon's presence: the sky frame's `bloodMoon`
      uCloudCover: { value: 1 }, // 0..1 — Atmosphere resets it to 0 for the sky-studio subject cards
    } satisfies DomeUniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor, midColor, horizonColor, sunColor, sunDir;
      uniform vec3 uMoonDir;
      uniform float uStar;
      uniform float uTime;
      uniform vec3 uCloudTint;
      uniform float uCloudCover;
      uniform float uBlood;
      varying vec3 vDir;
      ${cloudGlsl()}
      // GLSL hash: deterministic per integer cell (capture-stable: same vDir -> same stars each run).
      float hash13(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main() {
        float h = vDir.y;
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.22, h)); // thin pale horizon band
        col = mix(col, topColor, smoothstep(0.28, 0.85, h));             // vivid blue dominates the dome
        col = mix(col, horizonColor, smoothstep(0.0, -0.25, h));         // ground fade below horizon
        float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        col += sunColor * pow(s, 9.0) * 0.45;                            // tighter warm sun glow
        col += sunColor * pow(s, 120.0) * 1.3;                           // bright sun disc (blooms)
        // iter-165 TWILIGHT NIGHT SKY (stars + moon), gated by uStar (dusk-only; day/obsidian = 0
        // -> those frames stay byte-identical). Additive, matching the sun-glow technique above.
        if (uStar > 0.001) {
          float up = smoothstep(0.05, 0.35, h);          // upper dome only — no horizon/ground stars
          vec3 sd = normalize(vDir) * 34.0;              // star-field cell frequency
          vec3 cell = floor(sd);
          vec3 f = fract(sd);
          float hsh = hash13(cell);
          float starOn = step(0.985, hsh);              // ~1.5% of cells -> sparse, not noise
          float hb = hash13(cell + 19.3);               // 2nd hash: in-cell jitter + brightness
          vec2 jit = vec2(fract(hb * 7.0), fract(hb * 13.0));
          float d = length(f.xy - 0.5 - (jit - 0.5) * 0.6);
          float star = starOn * smoothstep(0.10, 0.0, d) * (0.45 + 0.55 * hb); // round point, varied
          col += vec3(0.85, 0.90, 1.0) * star * up * uStar * 2.2;             // cool-white stars
          // MOON — a soft cool hero disc on its own arc (uMoonDir, the sky frame's moonDir: the direction the
          // moon key light comes from). The sun-disc technique (pow), cooler, so the global Bloom blows it out.
          // Faded out just
          // below the horizon, so the twilight window where stars still show and the moon has set draws no
          // disc in the ground band.
          vec3 moonDir = normalize(uMoonDir);
          float moonUp = smoothstep(-0.03, 0.03, moonDir.y) * (1.0 - min(1.0, uBlood * 4.0));
          float md = max(dot(normalize(vDir), moonDir), 0.0);
          // A DEFINED cool moon disc (bold-flat coherent — a clean disc reads as a moon even against
          // a brightish dusk sky, unlike a soft pow-glow). ~3deg radius with a soft edge, + a halo.
          float disc = smoothstep(0.9982, 0.9991, md);
          col = mix(col, vec3(0.88, 0.92, 1.0), disc * uStar * moonUp);               // clean cool moon disc
          col += vec3(0.60, 0.66, 0.90) * pow(md, 26.0) * 0.40 * uStar * moonUp;      // soft cool halo (blooms)
        }
        ${BLOOD_GLSL}
        // CLOUDS (EXTERNAL-BASELINE #5): the shared field (render/cloudField.js) seen along the view ray from
        // the camera — the SAME plane the terrain samples toward the sun for their shadows. Flat two-tone
        // shapes, a lit body and a slightly shaded core, soft edges; no raymarch. Last, so a cloud covers
        // the sun and the stars behind it rather than being painted over by them.
        float cloudUp = smoothstep(0.02, 0.22, h);
        float cloudN = cloudNoise(cloudPlane(cameraPosition, normalize(vDir), uTime));
        float cloudD = smoothstep(CF_LO, CF_HI, cloudN);
        float cloudCore = smoothstep(CF_HI, CF_HI + 0.14, cloudN);
        vec3 cloudCol = mix(uCloudTint, uCloudTint * 0.84, cloudCore) + ${v3('halo')} * (moonLit * 0.35);
        col = mix(col, cloudCol, cloudD * cloudUp * 0.92 * uCloudCover * (1.0 - ${f(BLOOD_MOON.clear)} * moonClear));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  }) as THREE.ShaderMaterial & DomeMaterial;
}

let makeDome = makeClassicSkyDome;
/** Which dome material Atmosphere builds: render/webgpuRenderer.js installs the node one after init, before mount. */
export function setSkyDomeMaterialFactory(make: typeof makeDome) { makeDome = make; }
export function makeSkyDomeMaterial() { return makeDome(); }
