// clearIce.ts: a floor of clear black ice over deep water (world/frozenBays.ts): what lies and swims under it shows, bent and blue; cracks stand in it like panes of glass,
// strings of bubbles are frozen on their way up, snow has blown over parts of it. Drawn after the water, which it hides: it reads the world behind it for itself.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraFar, cameraNear, cameraPosition, cameraProjectionMatrixInverse, cameraViewMatrix, cameraWorldMatrix, clamp, dot, exp, float, floor, fract, getViewPosition, hash, length, max, min, mix,
  normalWorld, normalize, perspectiveDepthToViewZ, positionGeometry, positionLocal, positionView, positionWorld, pow, reflect, screenUV, smoothstep, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import type { Vec2, Vec3 } from '../types/nodes.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { edgeAt, HOLE_R, ICE_FACE, ICE_THICK, type FrozenBay } from '../world/frozenBays.ts';
import { colourBehind, depthBehind } from './behindNodes.ts';
import type { Tier } from './tierGovernor.ts';
import { mirrored, sheetTargets } from './waterMaterial.ts';
import { gradable, onScreen, skyAlong, water, waterShape } from './waterNodes.ts';

/** What changes of it. `under`: where what glows below is, and how strongly (x, z, metres down, light). `cracks`: where it is struck, how far they have run, metres, how they glow. `hole`: 0 whole, 1 broken. */
export interface Ice { under: THREE.Vector4; cracks: THREE.Vector4; hole: number }

/** Its shape, y 0 its face: a floor with a broken edge, lumps along it, and a side that goes down into the water. */
export function iceShape(bay: FrozenBay) {
  const p: number[] = [], side: number[] = [], index: number[] = [], ROUND = 168, RINGS = [0, 0.2, 0.42, 0.62, 0.8, 0.92, 1];
  RINGS.forEach((k) => { for (let i = 0; i < ROUND; i++) { const a = (i / ROUND) * Math.PI * 2, r = edgeAt(bay, a) * k; p.push(Math.cos(a) * r, 0, Math.sin(a) * r); side.push(0); } });
  for (const [out, y] of [[0, 0], [0.25, -0.22], [-0.1, -0.7], [-0.5, -ICE_THICK - 0.5]] as const) for (let i = 0; i < ROUND; i++) { const a = (i / ROUND) * Math.PI * 2, r = edgeAt(bay, a) + out; p.push(Math.cos(a) * r, y, Math.sin(a) * r); side.push(1); }
  const strip = (from: number, to: number) => { for (let i = 0; i < ROUND; i++) { const n = (i + 1) % ROUND; index.push(from + i, from + n, to + i, from + n, to + n, to + i); } };
  for (let k = 0; k + 1 < RINGS.length; k++) strip(k * ROUND, (k + 1) * ROUND);
  for (let k = 0; k < 3; k++) strip((RINGS.length + k) * ROUND, (RINGS.length + k + 1) * ROUND);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('side', new THREE.Float32BufferAttribute(side, 1)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

/** Straight seams between plates, in the cells `at` counts in: how far a point is from the nearest seam, its plate's own number, and which way its plate's middle lies. */
const seams = Fn(([at]: [Vec2]) => {
  const cell = floor(at).toVar(), here = at.sub(cell).toVar(), first = float(9).toVar(), own = float(0).toVar(), way = vec2(0).toVar(), to: Vec2[] = [];
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const c = cell.add(vec2(i, j)), n = hash(c.x.add(c.y.mul(1931)).add(70001)).toVar(), q = vec2(i, j).add(vec2(n, fract(n.mul(57.31)))).sub(here).toVar(), d = dot(q, q).toVar();
    to.push(q);
    If(d.lessThan(first), () => { first.assign(d); own.assign(fract(n.mul(311.7))); way.assign(q); });
  }
  const edge = float(9).toVar();
  for (const q of to) { const apart = q.sub(way).toVar(), l = dot(apart, apart).toVar(); If(l.greaterThan(1e-4), () => { edge.assign(min(edge, dot(way.add(q).mul(0.5), apart.div(l.sqrt())))); }); }
  return vec4(edge, own, way);
});

const lin = (hex: string) => vec3(...(new THREE.Color(hex).toArray() as [number, number, number]));

/** `bay` null: all the water there is, in a land under a winter that never ends (world/law.ts). It is drawn on the water's own sheet then, in the water's place. */
export function clearIce(bay: FrozenBay | null, ice: Ice, tier: Tier) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: true }), plain = tier === 'low', DEEP = plain ? 2 : tier === 'med' ? 3 : 5;
  m.name = `clear ice (${tier})`;
  const under = uniform(ice.under), cracks = uniform(ice.cracks), hole = uniform(0).onRenderUpdate(() => ice.hole);
  const centre = uniform(new THREE.Vector2());
  if (!bay) { m.positionNode = vec3(positionGeometry.x, ICE_FACE - SEA_LEVEL, positionGeometry.z); m.userData.centre = centre; }
  m.colorNode = Fn(() => {
    const p = positionWorld.xz.toVar(), own = bay ? positionLocal.xz.toVar() : p, toEye = cameraPosition.sub(positionWorld).toVar(), dist = length(toEye).toVar(), V = toEye.div(dist).toVar(), side = bay ? attribute<'float'>('side', 'float').toVar() : float(0), afar = bay ? float(0) : smoothstep(60, 260, dist).toVar();
    // The hole breaks along its plates: a plate whose middle is in it is gone.
    const big = seams(own.div(1.9)).toVar();
    if (bay) {
      const mid = own.add(big.zw.mul(1.9)), gone = hole.mul(smoothstep(0, 0.01, float(HOLE_R).sub(length(mid)))).mul(side.oneMinus());
      gone.greaterThan(0.5).discard();
    }
    const light = water.sunLight.mul(0.8).add(water.skyLight).toVar();
    const turned = vec2(p.x.mul(0.83).add(p.y.mul(0.56)), p.y.mul(0.83).sub(p.x.mul(0.56))), wind = (bay ? texture(water.webs, p.div(41).add(0.21)) : texture(water.webs, p.div(41).add(0.21)).mul(0.62).add(texture(water.webs, turned.div(173).add(0.57)).mul(0.38))).toVar(), fine = texture(water.webs, p.div(5.3).add(0.63)).toVar(), grain = texture(water.ripples, p.div(2.7)).rg.sub(0.5).toVar();
    const rim = (bay ? smoothstep(4.5, 0.4, float(bay.r).mul(0.96).sub(length(own))) : smoothstep(7, 0.6, waterShape(p).y)).toVar();

    // WHAT LIES UNDER IT, bent by the waves it froze in.
    const surf = positionView.z.negate().toVar(), d0 = depthBehind(screenUV).r.toVar(), slope = texture(water.ripples, p.div(9)).rg.sub(0.5).mul(0.22).add(grain.mul(0.035)).toVar();
    const nv = cameraViewMatrix.mul(vec4(slope.x.negate(), 0, slope.y.negate(), 0)).xy, z0 = perspectiveDepthToViewZ(d0, cameraNear, cameraFar).negate();
    const at = onScreen(screenUV.add(nv.mul(vec2(1, -1)).mul(min(z0.sub(surf), 4)).mul(0.3).div(max(surf, 1)))).toVar(), d = depthBehind(at).r.toVar();
    If(perspectiveDepthToViewZ(d, cameraNear, cameraFar).negate().lessThan(surf), () => { at.assign(screenUV); d.assign(d0); });
    const bed = cameraWorldMatrix.mul(vec4(getViewPosition(at, d, cameraProjectionMatrixInverse), 1)).xyz.toVar(), way = length(bed.sub(positionWorld)).toVar();
    const through = exp(vec3(0.42, 0.13, 0.075).mul(way.add(max(positionWorld.y.sub(bed.y), 0).mul(0.5))).negate());
    const deep = mix(lin('#0B4F78'), vec3(0.002, 0.012, 0.035), water.night.mul(0.9)).mul(light).toVar();
    // Whatever shines below lights the water round it.
    const flat = V.xz.div(max(V.y, 0.22)).mul(0.72).toVar(), glowAt = p.sub(flat.mul(under.z)), lamp = exp(length(glowAt.sub(under.xy)).div(-4.2)).mul(under.w).toVar();
    const body = colourBehind(at).rgb.mul(through).mul(0.85).add(deep.mul(through.oneMinus())).add(vec3(0.02, 0.5, 0.85).mul(lamp).mul(0.36)).toVar();

    // THE CRACKS are panes that stand in the ice: a sharp line where one meets the face, and a pale sheet that hangs from it, as deep as the eye sees along it.
    const bent = own.add(vec2(fine.a, fine.r).sub(0.5).mul(0.35)).toVar(), deepest = flat.mul(ICE_THICK * 1.3).toVar(), a = seams(bent.div(6.7)).toVar(), pane = smoothstep(0.012, 0.002, a.x).toVar();
    // How far in along the eye's way the next pane stands, out of how far it can see.
    const toward = max(dot(normalize(a.zw), deepest), 0), sheet = smoothstep(toward.div(6.7).add(0.004), 0, a.x);
    pane.assign(max(pane, sheet.mul(0.34)));
    if (!bay) {
      // From high up the small plates are lost, and the long rifts between fields of them stay.
      const far = own.add(texture(water.webs, turned.div(310)).ra.sub(0.5).mul(9)).div(74);
      pane.assign(max(pane.mul(smoothstep(130, 28, dist).mul(0.85).add(0.15)), smoothstep(dist.mul(0.00003).add(0.005), 0.001, seams(far).x).mul(0.8)));
    }
    if (!plain) pane.assign(max(pane, smoothstep(0.02, 0.004, seams(bent.div(2.3).add(9.1)).x).mul(0.4).mul(smoothstep(0.45, 0.62, wind.r.add(fine.a.mul(0.25))))));
    // BUBBLES hang under one another in strings, wide and thin like coins.
    const beads = float(0).toVar();
    for (let k = 0; k < DEEP; k++) {
      const q = own.sub(deepest.mul((k + 0.3) / DEEP)), cell = floor(q.div(0.8)), n = hash(cell.x.add(cell.y.mul(733)).add(4001)), r = fract(n.mul(311.3).add(k * 0.37)).mul(0.09).add(0.012);
      const off = length(fract(q.div(0.8)).sub(vec2(fract(n.mul(17.1)), fract(n.mul(91.7))).mul(0.5).add(0.25)));
      beads.assign(max(beads, smoothstep(r, r.mul(0.8), off).mul(smoothstep(r.mul(0.3), r, off).mul(0.6).add(0.4)).mul(smoothstep(0.66, 0.68, n)).mul(0.62 - 0.4 * k / DEEP)));
    }
    // Where it was struck they run out from there, and light comes up through them.
    const from = own.sub(cracks.xy).toVar(), far = length(from).toVar(), ray = fract(from.y.atan(from.x).div(6.2832).mul(9).add(fine.a.sub(0.5).mul(0.14))).sub(0.5);
    const star = smoothstep(cracks.z, cracks.z.sub(1.5), far).mul(max(smoothstep(0.05, 0.012, abs(ray).mul(far.mul(0.5))).mul(smoothstep(0.5, 1.8, far)), smoothstep(fine.a.mul(0.04).add(0.006), 0.003, big.x).mul(0.9))).mul(smoothstep(0, 0.4, cracks.z)).toVar();
    pane.assign(max(pane, star));
    const white = light.mul(0.86).toVar();
    body.assign(mix(body, white.mul(vec3(0.78, 0.92, 1)), clamp(pane.mul(0.6).add(beads.mul(0.62)), 0, 0.85)));
    body.addAssign(vec3(0.05, 0.7, 1).mul(star.mul(cracks.w).mul(0.72).add(pane.add(beads.mul(0.5)).mul(lamp).mul(0.5))));

    // THE FACE of it: the sky and whoever stands on it, sharp, and the sun.
    const N = normalize(mix(vec3(slope.x.mul(-0.035), 1, slope.y.mul(-0.035)), normalWorld, side)).toVar(), facing = max(dot(N, V), 0), fresnel = float(0.025).add(pow(facing.oneMinus(), 4.2).mul(0.9)).toVar(), R = reflect(V.negate(), N).toVar();
    R.assign(normalize(vec3(R.x, max(R.y, 0.012), R.z)));
    const sky = skyAlong(R).toVar();
    if (!plain) { const got = mirrored(tier === 'high' ? 14 : 7)(positionView, cameraViewMatrix.mul(vec4(R, 0)).xyz, clamp(dist.mul(3), 10, 400)).toVar(); sky.assign(mix(sky, got.rgb, got.a)); }
    const lit = mix(body, sky, fresnel).toVar();
    lit.addAssign(water.keyColor.mul(pow(max(dot(N, normalize(V.add(water.keyDir))), 0), 1400)).mul(1.6));

    // SNOW blown over it, in tongues along the wind, thick toward its edge.
    const drift = smoothstep(0.6, 0.8, wind.a.mul(0.7).add(fine.a.mul(0.32)).add(fine.g.mul(0.08)).add(rim.mul(0.42)).sub(bay ? smoothstep(14, 4, length(own)).mul(0.25) : float(0.04))).toVar();
    const soft = clamp(water.keyDir.y.mul(0.7).add(0.35).add(dot(grain, water.keyDir.xz).mul(-0.9)), 0.2, 1.1);
    const snow = lin('#EAF2FF').mul(water.sunLight.mul(soft).add(water.skyLight)).mul(0.98).add(vec3(0.02, 0.3, 0.5).mul(lamp).mul(0.25));
    lit.assign(mix(lit, snow, max(drift, afar.mul(0.55)).mul(0.94).mul(side.oneMinus())));
    // Its broken side is pale blue, light coming through from the top.
    const wall = mix(lin('#7FC6E6'), lin('#1D6C97'), smoothstep(-0.05, -0.9, positionLocal.y)).mul(light).mul(fine.a.mul(0.5).add(0.72));
    lit.assign(mix(lit, wall, side.mul(0.88)));
    return vec4(gradable(mix(lit, water.skyHorizon, smoothstep(900, 2700, dist))), 1);
  })() as unknown as Vec3;
  m.mrtNode = sheetTargets(1);
  return m;
}
