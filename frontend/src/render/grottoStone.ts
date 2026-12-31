// grottoStone.ts: the stone of a blue grotto: a photograph of rock laid from three sides, the colour and the light that were worked out for each corner
// (missions/secrets/grottoRock.ts), and the light that the pool throws up on the walls over it, moving.
import { AdditiveBlending, DoubleSide } from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { Fn, abs, attribute, clamp, dot, exp, float, materialColor, mix, normalLocal, normalView, normalize, positionGeometry, positionView, positionViewDirection, pow, sin, smoothstep, texture, transformNormalToView, uniform, uv, varying, vec2, vec3 } from 'three/tsl';
import { photograph } from './surface.ts';
import { water as sea } from './waterNodes.ts';
import { windTime } from './windNode.ts';

/** What the numbers of its corners are out of 1 (missions/halls/bake.ts). */
const FULL = 2;
/** How far the pool is awake, 0 to 1 (the pearl woke it), and how much of its own light is seen by the day outside, 0.6, and by night, 1. */
export interface Pool { woken: number; night: number }

const caustic = (at: Node<'vec2'>) => {
  const a = texture(sea.webs, at.div(5.2).add(vec2(windTime.mul(0.034), windTime.mul(0.021)))).r, b = texture(sea.webs, vec2(at.y, at.x.negate()).div(6.9).add(vec2(windTime.mul(-0.027), windTime.mul(0.031)))).r;
  return a.mul(b).mul(3).add(a.add(b).mul(0.16));
};

export function grottoStone(pool: Pool) {
  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  m.name = 'grotto stone';
  const p = varying(positionGeometry, 'vGrotto'), n = normalize(varying(normalLocal, 'vGrottoWay')).toVar(), way = abs(n);
  const w = pow(way, vec3(5)).toVar(), sum = w.x.add(w.y).add(w.z), share = [w.x, w.y, w.z].map((q) => q.div(sum)), uv = [p.zy, p.xz, p.xy].map((q) => q.div(3.4));
  const relief = [0, 1, 2].map((k) => texture(photograph('rock.normal', false), uv[k]!).xyz.toVar()), s = relief.map((r) => r.xy.mul(2).sub(1).mul(1.1));
  const photo = [0, 1, 2].map((k) => texture(photograph('rock.color', true), uv[k]!).rgb.mul(share[k]!)).reduce((a, b) => a.add(b) as never).mul(2).toVar();
  const bent = vec3(n.x, s[0]!.y.add(n.y), s[0]!.x.add(n.z)).mul(share[0]!).add(vec3(s[1]!.x.add(n.x), n.y, s[1]!.y.add(n.z)).mul(share[1]!)).add(vec3(s[2]!.x.add(n.x), s[2]!.y.add(n.y), n.z).mul(share[2]!));
  const own = varying(attribute<'vec3'>('tone', 'vec3')).mul(FULL), baked = varying(attribute<'vec4'>('lit', 'vec4')), lit = baked.rgb.mul(FULL);
  const woken = uniform(0).onRenderUpdate(() => pool.woken), dark = uniform(1).onRenderUpdate(() => pool.night);
  const wet = smoothstep(1.1, 0.1, p.y), hollow = smoothstep(0.02, 0.12, lit.b);
  m.colorNode = photo.mul(own).mul(mix(float(1), 0.7, wet));
  // What the pool lays on it, and its own web of light over that, up to some metres over the water.
  const lay = way.y.greaterThan(0.6).select(p.xz, vec2(p.x.add(p.z), p.y.mul(0.8))), near = exp(p.y.max(0).div(-3.6));
  const web = caustic(lay).mul(near).mul(hollow), blue = vec3(0.03, 0.55, 0.85);
  m.emissiveNode = photo.mul(0.6).add(0.2).mul(lit.mul(woken.mul(3).add(5)).add(blue.mul(web).mul(woken.mul(0.9).add(1.5)))).mul(dark);
  m.normalNode = transformNormalToView(normalize(bent));
  m.roughnessNode = clamp(mix(float(0.92), 0.38, wet), 0.2, 1);
  m.receivedShadowNode = Fn(([shadow]: [Node<'float'>]) => shadow.mul(baked.a)) as unknown as () => Node; // its types leave out the shadow it is handed
  return m;
}

/** Light that falls through a hole: thick where one looks through the most of it, thin at its edge, with slow streaks down it. Its colour is how strong it is. */
export function fallingLight() {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, fog: false });
  const at = uv(), thick = pow(abs(dot(normalize(normalView), positionViewDirection)), 2.2), streaks = sin(at.y.mul(5).add(windTime.mul(0.11))).mul(sin(at.y.mul(11).sub(windTime.mul(0.07)))).mul(0.22).add(0.8);
  m.colorNode = materialColor.mul(thick).mul(streaks).mul(smoothstep(0, 0.12, at.x)).mul(smoothstep(1, 0.5, at.x)).mul(smoothstep(0.6, 4, positionView.z.negate()));
  return m;
}
