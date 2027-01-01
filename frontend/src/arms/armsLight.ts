// armsLight.ts: the light a swing leaves in the world, each a sheet with one material: a blade's circle, a wave thrown from an edge, a lance, a wind, a ring of
// frost, ground that breaks. A sheet says where it is along its length (uv.x) and across it, from its inner edge (0) to the one that leads (1); the card tears it
// into strands by the noise that fire is torn by. Each is added to what is behind, and goes by tearing further, not by going faint.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { Fn, abs, exp, float, materialColor, materialOpacity, normalView, normalize, positionGeometry, positionView, positionWorld, pow, smoothstep, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { clock } from '../render/molten.ts';
import { cracks, fbm } from '../render/grain.ts';
import type { Triple } from '../types/place.ts';

const TAU = Math.PI * 2;

/** A strip between two curves: `at(u, v)` gives a point. */
function strip(n: number, rows: number, at: (u: number, v: number) => Triple) {
  const pos: number[] = [], spot: number[] = [], index: number[] = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= rows; j++) {
    const u = i / n, v = j / rows;
    pos.push(...at(u, v));
    spot.push(u, v);
    if (i < n && j < rows) {
      const a = i * (rows + 1) + j, b = a + rows + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(spot, 2));
  g.setIndex(index);
  return g;
}

/** A material of light from its strength (0 to 1, and white over that) at a dot, torn away as its opacity goes. */
function light(name: string, strength: (u: Node<'float'>, v: Node<'float'>, left: Node<'float'>) => Node<'float'>) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  m.colorNode = Fn(() => {
    const at = varying(uv(), 'vAlong'), s = strength(at.x, at.y, materialOpacity).max(0).toVar();
    return vec4(materialColor.mul(s).add(vec3(1.1).mul(pow(s.min(1.6), 3)).mul(0.5)), smoothstep(0, 0.35, materialOpacity));
  })();
  m.name = name;
  return m;
}
const strands = (along: Node<'float'>, across: Node<'float'>, long: number, fine: number) => fbm(vec2(along.mul(long), across.mul(fine))).mul(0.6).add(fbm(vec2(along.mul(long * 2.3).add(7), across.mul(fine * 2.7).add(3))).mul(0.4));
const edge = (v: Node<'float'>, sharp: number) => exp(float(1).sub(v).mul(-sharp)).mul(smoothstep(1, 0.985, v));

/** A blade's whole circle, brightest where the blade is now (u 1), its strands lying the way it went. */
export const whirl = () => ({
  shape: strip(96, 8, (u, v) => { const r = 0.3 + 0.74 * v, a = u * TAU; return [Math.cos(a) * r, 0.05 * v * v, Math.sin(a) * r]; }),
  look: light('whirl', (u, v, left) => {
    const n = strands(u.sub(clock.mul(0.9)), v, 2.2, 7), old = float(1).sub(u), lead = smoothstep(1, 0.965, u.add(float(1).sub(v).mul(0.07)));
    const torn = smoothstep(0, 0.4, n.mul(1.5).add(v.mul(0.55)).sub(old.mul(1.25)).sub(float(1).sub(left).mul(0.9)).sub(0.38));
    return torn.mul(edge(v, 26).mul(1.5).add(pow(v, 3).mul(n).mul(1.1)).add(0.03)).mul(lead).mul(pow(u, 0.7));
  }),
});

/** A crescent opening along +Z: the wave. Its edge leads, and what it is made of is torn off it backwards. */
export const wave = () => ({
  shape: strip(64, 10, (u, v) => {
    const a = (u - 0.5) * 2.7, deep = 1.25 * Math.max(0, Math.cos(a * 1.12)) ** 1.1, r = 1 - (1 - v) * deep;
    return [Math.sin(a) * (1 + 0.05 * v) * (0.72 + 0.28 * v), 0.12 * (1 - v) * (1 - v), Math.cos(a) * r - 0.7];
  }),
  look: light('wave', (u, v, left) => {
    const back = float(1).sub(v), n = strands(v.sub(clock.mul(2.6)), u.sub(0.5).mul(back.mul(0.25).add(1)), 1.1, 9).toVar(), ends = smoothstep(0, 0.16, u).mul(smoothstep(1, 0.84, u));
    const torn = smoothstep(0, 0.45, n.mul(1.7).add(v.mul(0.75)).sub(float(1).sub(left).mul(0.8)).sub(0.72));
    return torn.mul(edge(v, 15).mul(1.7).add(v.mul(v).mul(n).mul(0.85))).mul(ends);
  }),
});

/** A lance of light along +Z, one long: two sheets crossed, strands running back from its point. */
export const lance = () => ({
  shape: (() => {
    const sheet = (x: number, y: number) => strip(20, 4, (u, v) => { const w = (v - 0.5) * 0.52; return [x * w, y * w, u]; });
    const parts = [sheet(1, 0), sheet(0, 1)], g = new THREE.BufferGeometry(), index: number[] = [];
    for (const [name, size] of [['position', 3], ['uv', 2]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap((p) => [...p.getAttribute(name).array]), size));
    parts.forEach((p, k) => { for (const i of p.getIndex()!.array) index.push(i + k * p.getAttribute('position').count); p.dispose(); });
    g.setIndex(index);
    return g;
  })(),
  look: light('lance', (u, v, left) => {
    const off = abs(v.sub(0.5)).mul(2).toVar(), n = strands(u.add(clock.mul(3)), v, 1.3, 6);
    const wide = smoothstep(0, 0.75, u).mul(smoothstep(1, 0.86, u)).mul(0.8).add(0.02), body = smoothstep(1, 0, off.div(wide));
    return body.mul(body).mul(smoothstep(0, 0.5, n.mul(1.3).add(body.mul(0.9)).add(u.mul(0.4)).sub(float(1).sub(left).mul(1.1)).sub(0.45))).mul(u.mul(1.5).add(0.15)).add(pow(body, 9).mul(u).mul(left));
  }),
});

const disc = () => strip(96, 6, (u, v) => [Math.cos(u * TAU) * v, 0, Math.sin(u * TAU) * v]);
const ground = () => varying(positionWorld.xz, 'vGround');
const torn = (v: Node<'float'>, by: number, scale: number) => v.add(fbm(ground().mul(scale)).sub(0.5).mul(by));

/** Air driven out over the ground: thin torn rings. */
export const gust = () => ({
  shape: disc(),
  look: light('gust', (_u, v, left) => {
    const at = torn(v, 0.22, 1.1).toVar(), n = fbm(ground().mul(2.1).sub(clock.mul(0.6)));
    return exp(abs(at.sub(0.84)).mul(-30)).add(exp(abs(at.sub(0.66)).mul(-20)).mul(0.45)).mul(0.7).add(smoothstep(0.35, 0.9, at).mul(0.14)).mul(smoothstep(0.25, 0.75, n.add(left.mul(0.4)))).mul(smoothstep(1, 0.96, v));
  }),
});

/** Frost running out over the ground: ferns of it that stay where they grew, under a bright torn front. */
export const frost = () => ({
  shape: disc(),
  look: light('frost', (_u, v, left) => {
    const p = ground(), bend = fbm(p.mul(0.9)).sub(0.5).mul(1.6), at = torn(v, 0.26, 1.4).toVar();
    const ferns = cracks(fbm(p.mul(1.5).add(bend)), 9).add(cracks(fbm(p.mul(3.7).sub(bend)), 7).mul(0.6)).toVar();
    const rime = ferns.mul(smoothstep(0.1, 0.9, at)).mul(0.75).add(smoothstep(0.55, 0.95, at).mul(0.16));
    return rime.mul(smoothstep(0, 0.4, left.mul(1.5).sub(float(1).sub(v)))).add(exp(abs(at.sub(0.82)).mul(-17)).mul(0.8)).mul(smoothstep(1, 0.86, at)).mul(smoothstep(1, 0.94, v));
  }),
});

/** Ground that breaks: light in the cracks behind a front that runs out. */
export const quake = () => ({
  shape: disc(),
  look: light('quake', (_u, v, left) => {
    const p = ground(), bend = fbm(p.mul(0.7)).sub(0.5).mul(2), at = torn(v, 0.3, 1).toVar();
    const split = cracks(fbm(p.mul(0.95).add(bend)), 16).add(cracks(fbm(p.mul(2.3).add(bend)), 20).mul(0.5)).toVar();
    return split.mul(1.3).mul(smoothstep(0, 0.5, left.mul(1.6).sub(float(1).sub(v).mul(0.5)).sub(0.25))).add(exp(abs(at.sub(0.8)).mul(-12)).mul(fbm(p.mul(2)).add(0.1)).mul(0.8)).mul(smoothstep(1, 0.82, at)).mul(smoothstep(1, 0.92, v));
  }),
});

/** A low wall of cold standing round the front of the frost, tongues of it licking up. */
export const cold = () => ({
  shape: strip(96, 4, (u, v) => [Math.cos(u * TAU) * (1 + 0.06 * v), v, Math.sin(u * TAU) * (1 + 0.06 * v)]),
  look: light('cold', (_u, v, left) => {
    const p = ground(), n = fbm(vec2(p.x.add(p.y).mul(1.3), v.mul(0.8).sub(clock.mul(1.1)))).mul(0.6).add(fbm(vec2(p.x.sub(p.y).mul(2.3), v.mul(1.5).sub(clock.mul(1.9)))).mul(0.4));
    return smoothstep(0, 0.55, n.mul(1.25).sub(v.mul(0.85)).sub(0.12)).mul(float(1).sub(v)).mul(smoothstep(0, 0.14, v).mul(0.75).add(0.25)).mul(left);
  }),
});

/** A burst of light: whole and white at its middle, its rim torn and thin. */
export function flash() {
  const look = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  look.colorNode = Fn(() => {
    const p = positionGeometry, face = abs(normalize(normalView).dot(normalize(positionView))).toVar(), n = fbm(vec2(p.x.add(p.z.mul(0.7)), p.y.sub(p.z.mul(0.6)).sub(clock.mul(0.8))).mul(2.4)).mul(0.6).add(fbm(vec2(p.y.add(p.x), p.z.sub(p.x)).mul(5.5)).mul(0.4));
    const a = smoothstep(0.3, 1.15, face.mul(1.05).add(n.sub(0.5).mul(1.5))).toVar();
    return vec4(materialColor.mul(a.mul(a).mul(1.3).add(a.mul(0.3))).add(vec3(1.6).mul(pow(a.mul(face), 4))), materialOpacity);
  })();
  look.name = 'flash';
  return { shape: new THREE.SphereGeometry(1, 32, 20) as THREE.BufferGeometry, look };
}
