// paleHide.ts: the hide of something that has never seen the sun (missions/secrets/ListenerView.tsx): the Tidewyrm's own pictures, bleached, with lights that run along its
// flanks as they do on what lives in the deep.
import type { MeshStandardMaterial } from 'three';
import { DoubleSide } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { abs, dot, float, fract, luminance, max, mix, normalView, normalize, positionViewDirection, pow, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';

/** How brightly it shines, and how far its lights have run, seconds. */
export interface Shines { light: number; at: number }
/** `body`: the hide wrapped round it, whose picture runs along it; without, its head. */
export function paleHide(like: MeshStandardMaterial, shines: Shines, body: boolean) {
  const m = new MeshStandardNodeMaterial({ metalness: 0, side: body ? DoubleSide : like.side });
  m.name = body ? 'pale hide' : 'pale head';
  m.normalMap = like.normalMap; m.normalScale.copy(like.normalScale); m.roughnessMap = like.roughnessMap; m.aoMap = like.aoMap; m.roughness = 0.8;
  const own = like.map ? texture(like.map, uv()).rgb.toVar() : vec3(0.5), light = uniform(0).onRenderUpdate(() => shines.light), at = uniform(0).onRenderUpdate(() => shines.at), lum = luminance(own);
  const pale = mix(vec3(0.07, 0.13, 0.19), vec3(0.62, 0.72, 0.76), smoothstep(0.02, 0.4, lum));
  const rim = pow(float(1).sub(abs(dot(normalize(normalView), positionViewDirection))), 3);
  let spots: Node<'float'> = float(0);
  if (body) {
    // Two rows of lamps along each side, small and large by turns, and a pulse that runs from its head to its tail; the edges of its fins shine too.
    const u = uv().x.div(0.82), v = uv().y.mul(5.2), row = (across: number, big: number, shift: number) => { const q = vec2(abs(abs(u.sub(0.5)).sub(across)).mul(16), abs(fract(v.mul(1).add(shift)).sub(0.5)).mul(2.6)); return smoothstep(big, big * 0.45, q.length()); };
    const fin = smoothstep(1.17, 1.215, u);
    spots = max(max(row(0.21, 0.34, 0), row(0.13, 0.2, 0.5)), fin.mul(0.55)).mul(sin(v.mul(0.85).sub(at.mul(3.4))).mul(0.5).add(0.5).pow(2).mul(0.85).add(0.3));
  }
  // Its eyes are the one yellow thing on its head's picture: they burn, but for the slit.
  const eye = body ? float(0) : smoothstep(0.42, 0.6, own.g).mul(smoothstep(0.32, 0.12, own.b));
  m.colorNode = mix(pale, vec3(0.02, 0.1, 0.16), eye);
  m.emissiveNode = vec3(0.03, 0.62, 1).mul(spots.mul(4.2).add(rim.mul(0.12)).add(eye.mul(2.6))).mul(light).add(pale.mul(vec3(0.01, 0.05, 0.08)).mul(light));
  return m;
}
