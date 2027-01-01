// burning.ts: what the dragon's fire is made of where it has a body: the burning rock it throws and the flame that rock drags behind it, and the ground it has
// melted. Each is one shape and one material for as many as are up; what differs from one to the next is read off its mesh (`userData`).
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { Discard, Fn, If, abs, atan, clamp, exp, float, fract, fwidth, length, materialOpacity, max, min, mix, modelScale, normalView, normalize, positionGeometry, positionView, positionWorld, pow, sin, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { worldNow } from '../game/worldClock.ts';
import { grain, SPAN } from '../render/grain.ts';
import { PREMULTIPLIED } from '../render/hazardMarkMaterial.ts';
import { lightOnPuffs } from '../render/hazardPuffMaterial.ts';
import { once } from '../missions/lanterns/glow.ts';

const own = (name: string, fallback: number) => uniform(fallback).onObjectUpdate(({ object }) => object?.userData[name] ?? fallback);
/** World seconds, which a hitstop holds, wrapped so that they stay exact on the card. */
const clock = uniform(0).onRenderUpdate(() => (worldNow() / 1000) % 3600);
const sky = uniform(new THREE.Vector3(1, 1, 1)).onRenderUpdate((_, n) => { lightOnPuffs(n.value); });
const fbm = (p: Node<'vec2'>) => texture(grain(), p.div(SPAN)).level(0).g;
/** Bright along the noise's middle height: a crack. `thin` sharpens it. */
const cracks = (n: Node<'float'>, thin: number) => pow(float(1).sub(abs(n.mul(2).sub(1))), thin);
/** Molten stone by its heat, 0 to 1: a dull red, orange, a white yellow. */
const molten = (h: Node<'float'>) => mix(mix(vec3(0.5, 0.018, 0.003), vec3(1.5, 0.27, 0.03), smoothstep(0.1, 0.55, h)), vec3(2.3, 1.05, 0.24), smoothstep(0.62, 1, h));

/** How far the rock's middle is from its skin, and how far the flame trails behind it, metres. */
export const ROCK_M = 0.46, TRAIL_M = 3.6;

/** A lump of rock, its cracks white hot and its skin nearly black. */
export const rockShape = once(() => {
  const g = new THREE.IcosahedronGeometry(1, 3), p = g.getAttribute('position'), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const bump = Math.sin(v.x * 3.1 + 1.3) * Math.sin(v.y * 2.7 + 0.4) * Math.sin(v.z * 3.4 + 2.1), fine = Math.sin(v.x * 8.3 + v.y * 5.1) * Math.sin(v.z * 7.7 - v.y * 4.3);
    v.multiplyScalar(ROCK_M * (1 + 0.34 * bump + 0.09 * fine));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
});
export const rockLook = once(() => {
  const m = new MeshBasicNodeMaterial({ fog: false });
  m.colorNode = Fn(() => {
    const p = positionGeometry.div(ROCK_M), n = fbm(vec2(p.x.mul(1.7).add(p.y.mul(0.9)), p.z.mul(1.7).sub(p.y.mul(1.3)))).mul(0.6).add(fbm(vec2(p.y.mul(3.3).add(p.x), p.z.mul(3.1).sub(p.x.mul(1.2)))).mul(0.4));
    const glow = cracks(n, 5), front = normalView.z.max(0);
    return vec4(molten(clamp(glow.mul(1.25), 0, 1)).mul(glow.mul(1.5).add(0.25)).add(vec3(0.06, 0.03, 0.022).mul(front)), 1);
  })();
  m.name = 'dragon rock';
  return m;
});

/** The flame round the rock and behind it, a drop on its side: its head at the middle, its tail along -Z. */
export const trailShape = once(() => {
  const line: THREE.Vector2[] = [];
  for (let i = 0; i <= 26; i++) {
    const k = i / 26, along = k < 0.3 ? Math.cos(k / 0.3 * Math.PI / 2) * 0.72 : -(k - 0.3) / 0.7 * TRAIL_M;
    line.push(new THREE.Vector2(k < 0.3 ? Math.sin(k / 0.3 * Math.PI / 2) * 0.78 : 0.78 * (1 - ((k - 0.3) / 0.7) ** 1.5) + 0.02, along));
  }
  return new THREE.LatheGeometry(line, 28).rotateX(Math.PI / 2);
});
export const trailLook = once(() => {
  const m = new MeshBasicNodeMaterial({ ...PREMULTIPLIED, side: THREE.FrontSide });
  m.colorNode = Fn(() => {
    const p = positionGeometry, back = clamp(p.z.negate().div(TRAIL_M), 0, 1).toVar(), roll = own('roll', 0);
    // Round the drop without a seam: two sights of it from the side, each where it faces.
    const around = p.x.add(p.y.mul(0.8)), s = clock.add(roll);
    const slow = fbm(vec2(around.mul(1.6).add(roll), p.z.mul(0.9).add(s.mul(5.5)))), fine = fbm(vec2(p.x.sub(p.y).mul(3.1).sub(roll), p.z.mul(1.9).add(s.mul(9))));
    const edge = abs(normalize(normalView).dot(normalize(positionView))).toVar();
    const body = smoothstep(0.12, 0.8, edge).mul(1.15).sub(back.mul(0.55)).add(slow.sub(0.5).mul(back.mul(1.5).add(1.2))).add(fine.sub(0.5).mul(1.3)).toVar();
    const heat = clamp(body.mul(float(1.15).sub(back.mul(0.75))), 0, 1).toVar(), a = smoothstep(0.16, 0.62, body).mul(float(1).sub(smoothstep(0.72, 1, back))).mul(mix(mix(0.9, 0.4, smoothstep(0.5, 0.95, edge)), 1, smoothstep(0, 0.28, back))).toVar(); // the rock is seen through it
    If(a.lessThan(0.01), () => { Discard(); });
    return vec4(molten(heat).mul(0.82).mul(a), a.mul(0.5));
  })();
  m.name = 'dragon trail';
  return m;
});

/** Ground that has melted, on a flat round sheet one wide from its middle to its rim. Its mesh says how far it has `spread` (0 to 1, while it only warns), how `hot`
 *  it is (1, then down to 0 as it goes), and its `roll`. The rim is there from the first moment: what is inside it is what burns. */
export const lavaLook = once(() => {
  const m = new MeshBasicNodeMaterial({ ...PREMULTIPLIED, side: THREE.FrontSide });
  m.colorNode = Fn(() => {
    const spread = own('spread', 1), hot = own('hot', 1), roll = own('roll', 0), at = varying(positionGeometry.xy, 'vPool'), far = length(at).toVar(), px = fwidth(far).toVar();
    const on = varying(positionWorld.xz, 'vGround').add(roll), flow = vec2(clock.mul(0.1), clock.mul(-0.07));
    const wide = fbm(on.mul(0.8).add(flow)).toVar(), bend = vec2(wide, fbm(on.mul(0.8).sub(flow).add(5.3))).sub(0.5).mul(1.3);
    const plates = fbm(on.mul(1.75).add(bend).add(flow.mul(2))).toVar(), fine = fbm(on.mul(5.2).add(bend)).toVar();
    // While it warns the ground only cracks, from the middle out.
    const inside = float(1).sub(smoothstep(spread.sub(0.12), spread.add(0.02), far.add(fine.sub(0.5).mul(0.16)))).toVar();
    const shore = float(1).sub(smoothstep(0.8, 0.97, far.add(wide.sub(0.5).mul(0.3)))).toVar();
    const full = smoothstep(0.985, 1, spread);
    const seam = cracks(plates, 7).toVar(), glowing = clamp(seam.mul(0.85).add(smoothstep(0.53, 0.74, plates).mul(0.7).mul(hot)).add(fine.sub(0.5).mul(0.55)).add(float(1).sub(far).mul(0.16)), 0, 1).mul(hot.mul(0.75).add(0.25));
    const heat = mix(cracks(plates, 11), glowing, full).mul(sin(clock.mul(3).add(plates.mul(18))).mul(0.1).add(0.9)).toVar();
    const crust = vec3(0.05, 0.035, 0.032).mul(sky.add(0.15)).mul(fine.add(0.5));
    const ground = mix(crust, molten(heat), smoothstep(0.12, 0.42, heat)).toVar();
    const skin = inside.mul(shore).mul(mix(smoothstep(0.1, 0.5, heat), float(1), full)).toVar();
    const w = max(0.016, px.mul(1.3)), off = float(1).sub(far).toVar(), rim = max(float(1).sub(smoothstep(w.mul(0.6), w.mul(1.5), off)).mul(0.8), exp(off.mul(-16)).mul(fine.add(0.25)).mul(0.75)).mul(smoothstep(0, 0.25, hot)).toVar();
    const out = smoothstep(0, 0.14, hot);
    const a = max(skin, rim).mul(out).toVar();
    If(a.lessThan(0.01), () => { Discard(); });
    return vec4(mix(ground, vec3(1.25, 0.2, 0.03), rim.mul(float(1).sub(skin.mul(0.6)))).mul(a), a.mul(0.96));
  })();
  m.name = 'dragon lava';
  return m;
});

/** What a mark on the ground is drawn as (marks.ts DECAL_GEOMETRY): the danger language of the monsters' own marks (render/hazardMarkMaterial.ts), a rim at the full reach
 *  from the first moment and a fill that meets it at the blow, with the ground cracking in it. `half` is how far a sector opens to either side, or half a lane's width.
 *  How far it has filled is read off the material's opacity, which climbs from a quarter to three quarters (marks.ts decalOpacity). */
export function markLook(shape: 'ring' | 'disc' | 'sector' | 'lane', half = 0) {
  const m = new MeshBasicNodeMaterial({ ...PREMULTIPLIED });
  m.colorNode = Fn(() => {
    const at = varying(positionGeometry.xy, 'vMark'), r = modelScale.x, fill = clamp(materialOpacity.sub(0.25).div(0.5), 0, 1), out = length(at).mul(r).toVar();
    const on = varying(positionWorld.xz, 'vGround'), n = fbm(on.mul(1.5).add(vec2(clock.mul(0.22), clock.mul(-0.16)))).toVar(), split = cracks(fbm(on.mul(1.3)), 9).toVar();
    const along = shape === 'lane' ? at.x.mul(r) : out, px = fwidth(along).add(fwidth(at.y.mul(r)).mul(shape === 'lane' ? 1 : 0)).toVar();
    const off = shape === 'lane' ? min(float(half).sub(abs(at.y)).mul(r), min(at.x, float(1).sub(at.x)).mul(r))
      : shape === 'sector' ? min(r.sub(out), float(half).sub(abs(atan(at.y, at.x))).mul(out)) : shape === 'ring' ? min(r.sub(out), out.sub(r.mul(0.9))) : r.sub(out);
    const w = max(0.1, px.mul(1.6)), rim = float(1).sub(smoothstep(w.mul(0.6), w.mul(1.5), off)).toVar(), glow = exp(max(off, 0).mul(-2.6)).toVar();
    const behind = (shape === 'ring' ? float(1) : r.mul(fill).sub(along)).toVar(), inside = smoothstep(px.negate(), px, behind).toVar(), edge = inside.mul(exp(max(behind, 0).mul(shape === 'ring' ? -1 : -2))).toVar();
    const way = shape === 'lane' ? fract(at.x.mul(r).sub(abs(at.y).mul(r).mul(0.9)).div(2.4).sub(clock.mul(1.1))) : float(0);
    const arrows = shape === 'lane' ? smoothstep(0.5, 0.62, way).mul(float(1).sub(smoothstep(0.86, 0.98, way))).mul(inside.mul(0.3).add(0.2)) : float(0);
    const a = clamp(max(rim.mul(0.95), inside.mul(n.mul(0.28).add(0.1)).add(edge.mul(0.4)).add(glow.mul(n.mul(0.4).add(0.14))).add(split.mul(inside).mul(0.9)).add(arrows).add(0.07)), 0, 1).toVar();
    const hot = clamp(edge.mul(0.8).add(rim.mul(0.35)).add(split.mul(inside)), 0, 1);
    return vec4(mix(vec3(0.95, 0.03, 0.01), vec3(1.5, 0.36, 0.05), hot).mul(edge.mul(0.5).add(1)).mul(a), a.mul(rim.mul(0.4).add(0.5)));
  })();
  m.name = `dragon mark ${shape}`;
  return m;
}
