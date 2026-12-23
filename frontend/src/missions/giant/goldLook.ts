// goldLook.ts: how a line of mending gold looks: a thin bright seam in the crack, deeper at its edges, and a soft warm light
// on the stone beside it. goldNode.ts is the same for WebGPU; change both. Its geometry carries `gold`, four numbers a corner:
// across the line (0 to 1), the seam's half width as a share of the strip's, when gold gets there (0 to 1), and whose quarter.
import * as THREE from 'three';

/** What the driver writes each frame: how far each quarter has run, how bright it is, and where in its breath. */
export const goldUniforms = () => ({ front: { value: new THREE.Vector4() }, level: { value: 1 }, breath: { value: 0 } });
export type GoldUniforms = ReturnType<typeof goldUniforms>;

/** What it gives off in the seam's deep edge, in its middle, and on the stone beside it. */
export const DEEP = [1, 0.47, 0.07] as const, BRIGHT = [1, 0.74, 0.25] as const, NEAR = [1, 0.48, 0.09] as const;
/** The light beside the seam; how much brighter the running front is; how little a line fades that is thinner than a pixel. */
export const GLOW = 0.34, FRONT = 0.9, THIN = 0.42;
/** The crack's own dark lips, just outside the seam: without them gold is lost on a sunlit red shell. */
export const LIP = 0.5;

/** Laid over the stone, not into it: it covers where the seam is and only adds where its light falls. */
export const LAID = {
  transparent: true, depthWrite: false, fog: false, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -2,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
} as const;

const v3 = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(3)).join()})`;

export function goldLook(uniforms: GoldUniforms): THREE.Material {
  return new THREE.ShaderMaterial({
    ...LAID, name: 'giant gold', uniforms,
    vertexShader: `
      attribute vec4 gold; varying vec3 vGold; varying float vFront; uniform vec4 front;
      #include <common>
      #include <skinning_pars_vertex>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vGold = gold.xyz; vFront = dot(front, vec4(1. - step(.17, gold.w), step(.17, gold.w) - step(.5, gold.w), step(.5, gold.w) - step(.83, gold.w), step(.83, gold.w)));
        #include <begin_vertex>
        #include <skinbase_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      varying vec3 vGold; varying float vFront; uniform float level, breath;
      #include <common>
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        float x = abs(vGold.x * 2. - 1.), px = max(fwidth(vGold.x) * 2., 1e-4), past = vFront - vGold.z;
        // Far off a seam is thinner than a pixel: it is drawn one pixel wide, and fainter.
        float wide = max(vGold.y, px * .7), seam = (1. - smoothstep(wide - px * .55, wide + px * .55, x)) * pow(vGold.y / wide, ${THIN});
        float on = smoothstep(0., .03, past), front = on * (1. - smoothstep(.02, .16, past));
        float lip = ${LIP.toFixed(2)} * (1. - seam) * (1. - smoothstep(wide, wide * 2.4 + px, x));
        float glow = ${GLOW.toFixed(2)} * pow(max(0., 1. - x), 2.6), light = level * (1. + .15 * sin(breath - vGold.z * 5.)) * (1. + ${FRONT.toFixed(2)} * front);
        vec3 c = mix(${v3(DEEP)}, ${v3(BRIGHT)}, 1. - smoothstep(0., 1., x / wide));
        gl_FragColor = vec4((c * seam + ${v3(NEAR)} * glow * (1. - seam)) * light, seam + lip) * on;
      }`,
  });
}
