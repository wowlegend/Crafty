// fieldLook.ts: the water of the terraced fields (world/terraces.ts): a hand deep over dark mud, so still that hill, cloud and star stand in it; ruffled where a
// breath of wind crosses it. In some a red fern swims, and rings run out from whoever wades.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, If, attribute, cameraFar, cameraNear, cameraPosition, cameraViewMatrix, clamp, dot, exp, float, length, max, min, mix, normalize, perspectiveDepthToViewZ, positionView, positionWorld, pow, reflect, screenUV, sin,
  fract, normalLocal, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { Float, Vec2, Vec3, Vec4 } from '../types/nodes.ts';
import { cloths } from '../world/farLandMaps.ts';
import { FERN, RICE, SPILL } from '../world/terraces.ts';
import { aurora } from './aurora.ts';
import { colourBehind, depthBehind } from './behindNodes.ts';
import { wader } from './coverNodes.ts';
import { rangeInWater } from './rangeInWater.ts';
import { seams } from './seams.ts';
import { starfall } from './starfall.ts';
import { photograph } from './surface.ts';
import type { Tier } from './tierGovernor.ts';
import { glimpsed, mirrored, sheetTargets } from './waterMaterial.ts';
import { gradable, onScreen, rainRings, skyAlong, water } from './waterNodes.ts';
import { windAt, windTime } from './windNode.ts';

const lin = (hex: string) => vec3(...(new THREE.Color(hex).toArray() as [number, number, number]));
const away = (uv: Vec2) => perspectiveDepthToViewZ(depthBehind(uv).r, cameraNear, cameraFar).negate();

export function fieldWater(tier: Tier) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: true }), plain = tier === 'low', own = varying(attribute<'vec4'>('own', 'vec4')) as unknown as Vec4;
  m.name = `field water (${tier})`;
  m.colorNode = Fn(() => {
    const p = positionWorld.xz.toVar(), toEye = cameraPosition.sub(positionWorld).toVar(), dist = length(toEye).toVar(), V = toEye.div(dist).toVar(), t = windTime;
    const light = water.sunLight.mul(0.8).add(water.skyLight).toVar();
    // Still, but where a breath of wind crosses it; and a ring or two goes out from whoever stands in it.
    const breath = texture(water.ripples, p.div(vec2(61, 43)).sub(vec2(t.mul(0.013), t.mul(0.006)))).a.add(windAt(p).z.mul(0.1)).toVar(), stirred = smoothstep(0.5, 0.68, breath).mul(0.16).add(0.012).add(water.storm.mul(0.14)).toVar();
    const slope = texture(water.ripples, p.div(4.7).sub(vec2(t.mul(0.05), t.mul(0.021)))).rg.sub(0.5).add(texture(water.ripples, p.div(1.9).add(vec2(t.mul(0.03), t.mul(-0.06)))).rg.sub(0.5).mul(0.6)).mul(stirred).toVar();
    const off = p.sub(wader.xz).toVar(), far = length(off).toVar(), by = exp(far.mul(-0.75)).mul(smoothstep(2.2, 1.2, wader.y.sub(positionWorld.y).abs()));
    slope.addAssign(off.div(max(far, 0.2)).mul(sin(far.mul(9).sub(t.mul(7)))).mul(by).mul(0.16));
    if (!plain) slope.addAssign(rainRings(p).mul(water.rain).mul(smoothstep(34, 10, dist)).mul(0.5));

    // THE MUD under it, bent by what stirs it.
    const surf = positionView.z.negate().toVar(), nv = cameraViewMatrix.mul(vec4(slope.x.negate(), 0, slope.y.negate(), 0)).xy, deep = max(away(screenUV).sub(surf), 0).mul(V.y).toVar();
    const at = onScreen(screenUV.add(nv.mul(vec2(1, -1)).mul(min(deep, 0.5)).div(max(surf, 1)))).toVar();
    If(away(at).lessThan(surf), () => { at.assign(screenUV); });
    const silt = mix(lin('#8A7A58'), lin('#6E7A5E'), own.y).mul(light).mul(0.6), body = mix(silt, colourBehind(at).rgb.mul(vec3(0.5, 0.5, 0.44)), exp(deep.mul(-3.2))).toVar();

    // THE SKY in it, and what stands before the sky.
    const N = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar(), R = reflect(V.negate(), N).toVar();
    R.assign(normalize(vec3(R.x, max(R.y, 0.012), R.z)));
    const along = cameraViewMatrix.mul(vec4(R, 0)).xyz, sky = skyAlong(R).add(aurora.inWater(R)).add(starfall(R, float(0), 2.6)).toVar() as Vec3;
    const got = (plain ? glimpsed(positionView, along) : mirrored(tier === 'high' ? 16 : 8)(positionView, along, clamp(dist.mul(3), 24, 500))).toVar();
    sky.assign(mix(sky, got.rgb, got.a.abs()));
    const peaks = rangeInWater(R).toVar();
    sky.assign(mix(sky, peaks.rgb, peaks.a.mul(max(got.a, 0).oneMinus())));
    const shows = pow(max(dot(N, V), 0).oneMinus(), 2.6).mul(0.84).add(0.15) as unknown as Float;
    const lit = mix(body, sky, shows).toVar();
    const glint = dot(normalize(vec3(slope.x.mul(-1.6), 1, slope.y.mul(-1.6))), normalize(V.add(water.keyDir)));
    lit.addAssign(water.keyColor.mul(smoothstep(0.9988, 0.9999, glint)).mul(1.4));

    // THE FERN: a crowd of small leaves, red in the sun and green where they are young, in rafts that the wind has pushed together.
    If(own.x.greaterThan(FERN - 0.5).and(own.x.lessThan(FERN + 0.5)), () => {
      const wide = texture(cloths.cloth, p.div(19).add(own.y.mul(3))).toVar(), hand = texture(cloths.cloth, p.div(3.1).add(own.y.mul(5))).toVar(), grain = texture(cloths.cloth, p.div(0.43)).toVar(), leaf = seams(p.mul(9)).toVar(), close = smoothstep(16, 5, dist).toVar();
      const lies = smoothstep(0.47, 0.53, wide.r.mul(0.5).add(hand.b.mul(0.34)).add(grain.r.mul(0.2)).sub(by.mul(0.35))).mul(mix(float(1), smoothstep(0.02, 0.09, leaf.x), close.mul(0.7))).toVar();
      const red = mix(lin('#7A2231'), lin('#C4583F'), grain.b.mul(0.7).add(hand.r.mul(0.5)).sub(0.1)), tone = mix(red, lin('#8FA43C'), smoothstep(0.5, 0.68, hand.a.mul(0.6).add(grain.g.mul(0.35)).add(leaf.y.sub(0.5).mul(0.3).mul(close))));
      lit.assign(mix(lit, tone.mul(light).mul(grain.r.mul(0.7).add(leaf.y.mul(0.35).mul(close)).add(0.5)).mul(0.8), lies.mul(0.95)));
    });
    // YOUNG RICE, from so far off that no blade of it is drawn.
    If(own.x.greaterThan(RICE - 0.5).and(own.x.lessThan(RICE + 0.5)), () => {
      const row = texture(cloths.cloth, p.div(7.3)).r.mul(0.6).add(texture(cloths.cloth, p.div(1.7)).b.mul(0.4));
      lit.assign(mix(lit, mix(lin('#6F9A2C'), lin('#A9C84A'), row).mul(light).mul(0.72), smoothstep(34, 80, dist).mul(smoothstep(0.3, 0.6, row)).mul(0.62)));
    });
    // Nothing at the very edge, so that it never ends in a line.
    lit.assign(mix(colourBehind(screenUV).rgb, lit, smoothstep(0, 0.03, deep)));
    const much = float(1).toVar();
    // WHERE A FIELD RUNS OVER: threads of water down the bank, and the white that spreads from its foot.
    If(own.x.greaterThan(SPILL - 0.5), () => {
      const foot = own.x.sub(SPILL).div(0.9).toVar(), run = own.w.sub(t.mul(2.1)), side = own.z.abs();
      const broad = texture(cloths.cloth, vec2(own.z.mul(0.31).add(own.y.mul(7)), run.div(3.1))).toVar(), fine = texture(cloths.cloth, vec2(own.z.mul(0.83).add(own.y.mul(3)), run.div(1.3).add(0.4))).toVar();
      const thread = smoothstep(0.42, 0.66, broad.r.mul(0.55).add(fine.b.mul(0.45))), falls = smoothstep(2.2, 3.4, own.w).toVar(), edge = smoothstep(1, 0.45, side.add(broad.a.sub(0.5).mul(0.7)));
      const white = light.mul(vec3(0.86, 0.93, 0.95)), there = edge.mul(mix(thread.mul(0.72).add(0.2), smoothstep(0.3, 0.9, fine.r.add(broad.r).sub(foot.mul(0.9))), foot)).mul(falls).toVar();
      lit.assign(mix(mix(body, sky, 0.45), white, thread.mul(0.55).add(0.35)));
      much.assign(clamp(there, 0, 1)); // over the field's own water, which is drawn before it
    });
    return vec4(gradable(mix(lit, water.skyHorizon, smoothstep(900, 2700, dist))), much);
  })() as unknown as Vec3;
  m.mrtNode = sheetTargets(1);
  return m;
}

/** The walls that hold the fields (world/fieldWalls.ts): stones of every size and shape laid dry, moss in between, green hanging down over whole stretches of them, and dark where
 *  water runs over them. */
export function fieldWall(tier: Tier) {
  const plain = tier === 'low', m = new MeshStandardNodeMaterial({ metalness: 0 }), own = varying(attribute<'vec4'>('own', 'vec4')) as unknown as Vec4, faces = normalize(varying(normalLocal)) as unknown as Vec3;
  m.name = `field wall (${tier})`;
  // From farther off than a stone or a leaf can be told from its neighbour, it has the colour of all of them.
  const dist = length(positionView), close = smoothstep(46, 14, dist).toVar(), stones = smoothstep(120, 38, dist).toVar();
  const u = own.x, v = own.y, cap = smoothstep(0.03, -0.03, v).toVar(), broad = texture(cloths.cloth, vec2(u.div(9.1).add(own.w.mul(9)), v.div(6.1).add(own.w))).toVar(), fine = texture(cloths.cloth, vec2(u.div(1.9).add(own.w.mul(5)), v.div(1.7))).toVar();
  // Each stone is a cell of its own, longer than it is high, and the courses waver.
  const at = vec2(u, max(v, -0.5)).add(fine.rb.sub(0.5).mul(0.22)).add(vec2(0, broad.a.sub(0.5).mul(0.8))).div(vec2(0.6, 0.36)).add(own.w.mul(40)).toVar(), it = seams(at).toVar(), dice = mix(float(0.45), it.y, stones);
  const photo = vec2(u, v).div(1.7).add(it.y.mul(7)), grain = texture(photograph('rock.color', true), photo).rgb.toVar(), relief = texture(photograph('rock.normal', false), photo).xyz.toVar();
  const solid = mix(float(0.8), smoothstep(0.01, 0.09, it.x.add(relief.x.sub(0.5).mul(0.05))), stones).toVar(), bulge = it.zw.mul(smoothstep(0.3, 0.02, it.x)).mul(-1.3).add(relief.xy.sub(0.5).mul(1.2)).mul(stones);
  const side = normalize(vec3(faces.z, 0, faces.x.negate().add(1e-4))), out = normalize(vec3(faces.x, 0, faces.z).add(1e-4));
  const tone = mix(mix(lin('#8B877C'), lin('#B5AA94'), dice), lin('#6C6E70'), smoothstep(0.72, 0.86, fract(dice.mul(7.3)))), stone = tone.mul(grain).mul(2.1);
  const leaf = texture(cloths.cloth, vec2(u.div(0.83), v.div(0.97))).toVar();
  // Moss in the joints and on the top; turf and creepers that come down over it, as far as they please.
  const hangs = smoothstep(0.1, -0.12, v.sub(smoothstep(0.48, 0.66, broad.r).mul(2.9)).sub(fine.g.sub(0.5).mul(1.1)).sub(leaf.r.sub(0.5).mul(0.35))).toVar(), joints = max(smoothstep(0.5, 0.68, broad.b.mul(0.5).add(fine.a.mul(0.25)).add(smoothstep(0.8, 0, v).mul(0.26)).add(solid.oneMinus().mul(0.2)).add(own.z.mul(0.12))).mul(0.85), hangs).toVar();
  // Its top is a walk of flat stones with turf between and over some of them, and turf alone farther in.
  const mossy = mix(joints, max(max(smoothstep(0.5, 0.6, broad.g.mul(0.4).add(fine.a.mul(0.6))), solid.oneMinus()), smoothstep(-0.62, -0.78, v)), cap).toVar();
  // Leaf lies on leaf, each with a dark line under it; and here and there it is in flower.
  const shade = leaf.b.mul(0.75).add(0.12), blooms = smoothstep(0.5, 0.6, broad.g).mul(cap.oneMinus()), tuft = plain ? null : seams(vec2(u, v.mul(0.8)).mul(7).add(leaf.rb.mul(0.8))).toVar();
  const lit = tuft ? mix(shade, clamp(tuft.w.mul(-0.7).add(tuft.y.mul(0.5)).add(leaf.b.mul(0.5)).add(0.05), 0, 1), close) : shade, flower = blooms.mul(tuft ? mix(float(0.07), step(0.91, tuft.y).mul(smoothstep(0.31, 0.23, length(tuft.zw))), close) : float(0.07));
  const leans = tuft ? side.mul(tuft.z).sub(vec3(0, 1, 0).mul(tuft.w)).mul(close.mul(1.1).mul(cap.oneMinus())) : side.mul(leaf.r.sub(0.5));
  const moss = mix(mix(lin('#263D12'), lin('#98B746'), lit), mix(lin('#EBD9E4'), lin('#C07FCB'), step(0.5, fract(own.w.mul(9.7)))).mul(leaf.g.mul(0.5).add(0.7)), flower), wet = max(own.z, smoothstep(1.9, 2.5, v).mul(0.8)).toVar();
  m.normalNode = transformNormalToView(normalize(faces.add(mix(side.mul(bulge.x).add(mix(vec3(0, -1, 0), out, cap).mul(bulge.y)), leans, mossy))));
  m.colorNode = mix(mix(lin('#2B281F'), stone, solid), mix(moss, mix(lin('#4F7422'), lin('#9CBA4A'), leaf.b.mul(0.6).add(fine.r.mul(0.5)).sub(0.05)), cap), mossy).mul(mix(float(1), float(0.5), wet.mul(mossy.mul(-0.5).add(1))));
  m.aoNode = mix(float(1), float(0.5), smoothstep(0.1, 2.6, v)).mul(solid.max(mossy).mul(0.5).add(0.5));
  m.roughnessNode = mix(float(0.93), float(0.34), wet.mul(0.85).mul(mossy.oneMinus()));
  return m;
}
