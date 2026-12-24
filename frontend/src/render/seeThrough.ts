// seeThrough.ts: a great body between the lens and the hero opens round the hero: the player sees whom they play and what they strike
// through its neck or its wing, whichever way it leans. The hole is one size on the screen, soft at its rim, and whatever comes nearer to
// the lens than an arm is gone. Its shadow stays whole. Bodies that can stand over a hero wear it, and the built places, whose pillars the
// camera goes by (never their floors): a pixel thrown away costs a phone its early depth test. The nodes' own is seeThroughNode.ts.
import { Vector3, Vector4, type Material, type PerspectiveCamera } from 'three';

/** Where the hero's middle is from the lens, in the camera's own space; `w`: how far the lens stands off, 0 in the hero's own eyes. */
export const sightline = { value: new Vector4(0, 0, -1, 0) };
/** How far the hole has opened into a cutaway, 0 to 1: a wall or a roof is in the way, and most of the picture would be of it. */
export const cutaway = { value: 0 };
/** The hole's half width at the hero, metres, and at the lens, and how much wider a cutaway is at each; how far before the hero it ends, a cutaway too; how near the lens nothing is drawn. */
export const HOLE = { hero: 1.45, lens: 0.2, heroCut: 1.5, lensCut: 2.3, short: 0.6, shortCut: -0.1, near: 1.3, ghost: 0.08 } as const;

/** Of a place, what is lower than this from the hero's middle, metres, is what they stand on, and hides nobody. */
export const FLOOR = -0.75;

const _p = new Vector3();
export function lookPast(camera: PerspectiveCamera, x: number, y: number, z: number, amount: number) {
  _p.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
  sightline.value.set(_p.x, _p.y, _p.z, amount);
}

const f = (n: number) => n.toFixed(3);
const gone = (stands: boolean) => `{
  vec3 sp = -vViewPosition; float sl = max(0.001, length(uSight.xyz)), sa = dot(sp, uSight.xyz) / sl;
  float wide = mix(${f(HOLE.lens)}, ${f(HOLE.hero)}, clamp(sa / sl, 0.0, 1.0)), off = length(sp - uSight.xyz * (sa / sl));
  float gone = (1.0 - smoothstep(wide * 0.75, wide * 1.2, off)) * (1.0 - smoothstep(sl - ${f(HOLE.short + 0.6)}, sl - ${f(HOLE.short)}, sa)) * ${f(1 - HOLE.ghost)};
  gone = max(gone, 1.0 - smoothstep(${f(HOLE.near)}, ${f(HOLE.near * 1.5)}, length(sp))) * uSight.w;
  ${stands ? `if (dot(sp - uSight.xyz, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) < ${f(FLOOR)}) gone = 0.0;` : ''}
  if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < gone) discard;
}`;

/** Any of three's own materials, the painted ones included, before it is first compiled. `stands`: what the hero stands on is kept. */
export function seeThrough<M extends Material>(material: M, stands = false): M {
  const { onBeforeCompile } = material, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.uniforms.uSight = sightline;
    const lit = shader.fragmentShader.includes('varying vec3 vViewPosition') || /#include <(lights_\w+_pars_fragment|normal_pars_fragment)>/.test(shader.fragmentShader);
    if (!lit) {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vViewPosition;').replace('#include <project_vertex>', '#include <project_vertex>\nvViewPosition = -mvPosition.xyz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vViewPosition;');
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uSight;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${gone(stands)}`);
  };
  material.customProgramCacheKey = () => `${key}|seeThrough${stands ? ' but its floor' : ''}`;
  return material;
}
