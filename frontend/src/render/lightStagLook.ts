// lightStagLook.ts: how the stag of light is made (world/lightStag.ts): lights strewn over the model of a caribou, that walk with its limbs (herdMaterial.ts beastPose),
// wander a little about their own places, fall behind it as a wake, and fly apart when it is startled; and within them the ghost of its hide, bright where it turns from
// the eye, that keeps the beast whole from afar. Two draws, and nothing to write but where it is.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, cross, dot, exp, float, Fn, fract, length, max, mix, normalize, positionGeometry, sin, smoothstep, step, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Float, Vec3, Vec4 } from '../types/nodes.ts';
import { makeSeededRandom } from '../game/seededRandom.ts';
import { beastPose } from './herdMaterial.ts';
import { herdGeometry, STUFF } from './herdShape.ts';
import { windTime } from './windNode.ts';

/** The most lights it is made of. */
export const LIGHTS = 1250;
/** Floats of a light: its place on the beast and its dice; then its limb's words. */
const WORDS = [['aRest', 0], ['aHinge', 4], ['aPart', 8], ['aLook', 12]] as const, STRIDE = 16;

/** Lights over the skin of `shape`, evenly by its area, thicker where it is horn. */
function strewn(shape: THREE.BufferGeometry): THREE.InstancedInterleavedBuffer {
  const at = shape.getAttribute('position'), words = (['aHinge', 'aPart', 'aLook'] as const).map((n) => shape.getAttribute(n)), index = shape.index!, r = makeSeededRandom('the stag of light');
  const tri = index.count / 3, upTo = new Float32Array(tri), [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let all = 0;
  for (let i = 0; i < tri; i++) {
    const [p, q, s] = [index.getX(i * 3), index.getX(i * 3 + 1), index.getX(i * 3 + 2)];
    a.fromBufferAttribute(at, p); b.fromBufferAttribute(at, q).sub(a); c.fromBufferAttribute(at, s).sub(a);
    const stuff = words[2]!.getZ(p);
    upTo[i] = all += b.cross(c).length() * (stuff === STUFF.horn ? 3.2 : stuff === STUFF.eye ? 12 : a.z > 0.6 ? 1.6 : 1);
  }
  const out = new Float32Array(LIGHTS * STRIDE);
  for (let k = 0; k < LIGHTS; k++) {
    const want = r() * all;
    let lo = 0, hi = tri - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (upTo[m]! < want) lo = m + 1; else hi = m; }
    let u = r(), v = r();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const ids = [0, 1, 2].map((q) => index.getX(lo * 3 + q)), w = [1 - u - v, u, v], o = k * STRIDE;
    for (let q = 0; q < 3; q++) { out[o] = out[o]! + at.getX(ids[q]!) * w[q]!; out[o + 1] = out[o + 1]! + at.getY(ids[q]!) * w[q]!; out[o + 2] = out[o + 2]! + at.getZ(ids[q]!) * w[q]!; }
    out[o + 3] = r();
    // What limb it is on is its first corner's word; how far it turns with it, all three's.
    words.forEach((word, n) => { for (let e = 0; e < 4; e++) out[o + 4 + n * 4 + e] = word.getComponent(ids[0]!, e); });
    for (const e of [1, 2]) out[o + 8 + e] = ids.reduce((s, id, q) => s + words[1]!.getComponent(id, e) * w[q]!, 0);
  }
  return new THREE.InstancedInterleavedBuffer(out, STRIDE, 1);
}

export function makeLightStag() {
  /** Where its feet are and its heading; its stride, its gait, its head and its dice; the slope, the lean, where it looks and its size (herdMaterial.ts). */
  const at = uniform(new THREE.Vector4()), gait = uniform(new THREE.Vector4()), lie = uniform(new THREE.Vector4(0, 0, 0, 1));
  /** Where the whole of it stands in the world: what follows is told from there. */
  const place = uniform(new THREE.Vector3());
  /** How far it has gone to pieces, 0 to 1 and on; how bright it is; how fast it walks, 0 to 1. */
  const apart = uniform(0), bright = uniform(0), walks = uniform(0);
  const pose = [at, gait, lie] as unknown as [Vec4, Vec4, Vec4], hide = herdGeometry('caribou', 'fine'), body = vec3(at.x, at.y.add(lie.w.mul(0.95)), at.z);

  const quad = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry(), all = strewn(hide);
  g.index = quad.index;
  for (const a of ['position', 'uv', 'normal']) g.setAttribute(a, quad.getAttribute(a));
  for (const [name, off] of WORDS) g.setAttribute(name, new THREE.InterleavedBufferAttribute(all, 4, off));
  const m = new MeshBasicNodeMaterial({ name: 'stag of light', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), shine = varying(vec4(0), 'vStagLight');
  m.positionNode = Fn(() => {
    const own = attribute('aRest', 'vec4') as unknown as Vec4, look = attribute('aLook', 'vec4') as unknown as Vec4, d = own.w, e = fract(d.mul(91.7)), f = fract(d.mul(517.3)), horn = step(0.5, look.z).mul(step(look.z, 1.5)), eye = step(2.5, look.z).mul(step(look.z, 3.5));
    const { p, fwd } = beastPose(own.xyz as unknown as Vec3, attribute('aPart', 'vec4') as unknown as Vec4, attribute('aHinge', 'vec4') as unknown as Vec4, look)(...pose);
    // Each wanders about its place; one in five comes loose, and is left behind and rises.
    const loose = step(e, 0.2).mul(eye.oneMinus()), age = fract(windTime.mul(0.16).add(f.mul(7))).toVar(), wander = vec3(sin(windTime.mul(1.3).add(d.mul(70))), sin(windTime.mul(1.1).add(e.mul(90))), sin(windTime.mul(1.7).add(f.mul(80)))) as unknown as Vec3;
    const left = loose.mul(age), spot = p.add(wander.mul(mix(float(0.018), 0.16, left))).sub(fwd.mul(left.mul(walks).mul(4.2))).add(vec3(0, left.mul(left).mul(1.7), 0)).toVar();
    // Startled, it bursts from its middle, turns in the air and goes up between the trees, each light in its own time.
    const goes = max(apart.sub(d.mul(0.18)), 0).toVar(), out = normalize(spot.sub(body).add(wander.mul(0.3)).add(vec3(0, 0.25, 0))), burst = float(1).sub(exp(goes.mul(-3.6)));
    spot.addAssign(out.mul(burst.mul(e.mul(3.6).add(1.6))));
    spot.addAssign(vec3(sin(goes.mul(4).add(f.mul(40))), goes.mul(1.4), sin(goes.mul(3.3).add(e.mul(40)))).mul(goes.mul(f.add(0.5))));
    const away = spot.add(place).sub(cameraPosition).toVar(), far = length(away).toVar(), dir = away.div(max(far, 0.1)), right = normalize(cross(dir, vec3(0, 1, 0))), top = cross(right, dir);
    // Never finer than a point of the picture: what is too far to be so small is as much dimmer.
    const wide = mix(mix(float(0.02), 0.046, f.mul(f)), 0.032, horn).add(eye.mul(0.03)), size = max(wide, far.mul(0.0022)).toVar(), dim = wide.div(size);
    const beats = sin(windTime.mul(e.mul(3).add(1.6)).add(d.mul(60))).mul(0.3).add(0.8), gold = mix(mix(vec3(1, 0.42, 0.08), vec3(1, 0.66, 0.24), f), vec3(1, 0.86, 0.56), max(horn, eye));
    const gone = smoothstep(1.05, 0.35, goes.add(d.mul(0.1))), fades = mix(float(1), float(1).sub(age).mul(smoothstep(0, 0.08, age)), loose);
    shine.assign(vec4(gold.mul(beats).mul(mix(float(1), 1.5, horn)).mul(eye.mul(2).add(1)).mul(mix(float(1), dim, 0.8)).mul(gone).mul(fades).mul(bright), 1));
    return spot.add(right.mul(positionGeometry.x.mul(size))).add(top.mul(positionGeometry.y.mul(size)));
  })() as unknown as Vec3;
  const r = length(uv().sub(vec2(0.5, 0.5)).mul(2)), core = smoothstep(1, 0, r);
  // Their alpha is how far the picture takes this frame's points over the ones it has gathered (nodePostFx.tsx), or the wood behind them would turn to grain.
  const heart = smoothstep(0.42, 0.1, r), taken = max(max(heart, core.pow(2.2).mul(0.3)), 0.002);
  m.colorNode = vec4(shine.xyz.mul(core.pow(2.2).mul(1.1).add(heart.mul(2.6))).div(taken), taken);
  const lights = new THREE.Mesh(g, m);

  // Its hide, seen only where it turns away.
  const ghost = new MeshBasicNodeMaterial({ name: 'ghost of a stag', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), rim = varying(float(0), 'vStagRim'), own = varying(positionGeometry, 'vStagRest');
  ghost.positionNode = Fn(() => {
    const { p, fwd, side, above } = beastPose(positionGeometry as unknown as Vec3, attribute('aPart', 'vec4') as unknown as Vec4, attribute('aHinge', 'vec4') as unknown as Vec4, attribute('aLook', 'vec4') as unknown as Vec4)(...pose);
    const n = attribute('normal', 'vec3') as unknown as Vec3, turned = normalize(side.mul(n.x).add(above.mul(n.y)).add(fwd.mul(n.z)));
    rim.assign(float(1).sub((dot(turned, normalize(cameraPosition.sub(p).sub(place))) as unknown as Float).abs()));
    return p;
  })() as unknown as Vec3;
  const veins = sin(own.y.mul(17).add(sin(own.z.mul(9)).mul(1.6)).sub(windTime.mul(1.4))).mul(0.5).add(0.5).pow(5);
  const edge = rim.pow(2.4), hides = edge.mul(0.5).add(0.05);
  ghost.colorNode = vec4(mix(vec3(0.9, 0.4, 0.09), vec3(1, 0.75, 0.4), rim).mul(edge.mul(0.62).add(veins.mul(0.05)).add(0.022)).mul(bright).mul(smoothstep(0.32, 0, apart)).div(hides), hides);
  hide.instanceCount = 1;
  const skin = new THREE.Mesh(hide, ghost), group = new THREE.Group();
  for (const mesh of [skin, lights]) { mesh.frustumCulled = false; mesh.renderOrder = 5; group.add(mesh); }
  group.name = 'stag-of-light'; group.userData.apart = apart;
  return {
    group, place: place.value, at: at.value, gait: gait.value, lie: lie.value, apart, bright, walks,
    /** How many lights it has now. */ count(n: number) { g.instanceCount = Math.min(LIGHTS, n); },
    dispose() { g.dispose(); hide.dispose(); m.dispose(); ghost.dispose(); },
  };
}
