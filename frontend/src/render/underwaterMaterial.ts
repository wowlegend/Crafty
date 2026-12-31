import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, texture, mrt, vec2, vec3, vec4, float, mix, min, max, exp, pow, dot, sin, fract, select, smoothstep, luminance, normalize, reflect, length, clamp,
  positionGeometry, positionWorld, cameraPosition, cameraViewMatrix, cameraWorldMatrix, cameraProjectionMatrixInverse, getViewPosition, screenUV, screenCoordinate,
  interleavedGradientNoise,
} from 'three/tsl';
import * as THREE from 'three';
import { colourBehind, colourBehindSunk, depthBehind } from './behindNodes.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { water, waterShape, waterKind, toWind, fromWind, swell, swellHeight, caustics, onScreen, gradable } from './waterNodes.ts';
import { waterVertex, sheetTargets } from './waterMaterial.ts';
import { windTime } from './windNode.ts';
import type { Float, Vec3 } from '../types/nodes.ts';

// Below the surface: the water between the eye and what it looks at (createDepthsMaterial, a sheet over the whole screen),
// and the surface seen from beneath (createUndersideMaterial).

const lin = (hex: string) => vec3(...new THREE.Color(hex).toArray());
const MURK = lin('#249FC4'), MURK_LAKE = lin('#2C7F86'), MURK_BOG = lin('#4A5A2C');
const murk = (kind: Vec3) => mix(mix(MURK_LAKE, MURK, kind.x), MURK_BOG, kind.z);
/** Light lost to a metre of looking: about 30 m of sight in the open sea, 7 in a swamp. */
const loss = (kind: Vec3) => mix(mix(vec3(0.2, 0.1, 0.095), vec3(0.115, 0.05, 0.045), kind.x), vec3(0.3, 0.2, 0.42), kind.z);

/** The water's glow along a look: brighter upward, darker the deeper the eye. */
const glowAlong = (kind: Vec3, dir: Vec3) => murk(kind).mul(water.sunLight.mul(1.5).add(water.skyLight.mul(1.4)))
  .mul(exp(float(SEA_LEVEL).sub(cameraPosition.y).max(0).mul(-0.05))).mul(dir.y.mul(0.55).add(0.75));

/** Shafts of light along a look: the web of light on the surface, followed down along the sun. */
const shaftsAlong = (kind: Vec3, dir: Vec3, len: Float) => {
  const STEPS = 6, t = windTime, lit = float(0).toVar();
  const jitter = fract(interleavedGradientNoise(screenCoordinate.xy).add(water.dither));
  const sunDown = vec2(water.keyDir.x, water.keyDir.z).div(max(water.keyDir.y, 0.4)).mul(0.6);
  for (let i = 0; i < STEPS; i++) {
    const s = jitter.add(i).div(STEPS).mul(min(len, 22));
    const at = cameraPosition.add(dir.mul(s));
    const onTop = at.xz.add(sunDown.mul(float(SEA_LEVEL).sub(at.y)));
    const beam = texture(water.webs, onTop.div(17).add(vec2(t.mul(0.011), t.mul(-0.008)))).level(3).a
      .mul(texture(water.webs, onTop.div(11).sub(vec2(t.mul(0.009), t.mul(0.012)))).level(3).a);
    lit.addAssign(smoothstep(0.16, 0.36, beam).mul(exp(s.mul(-0.07))).mul(exp(float(SEA_LEVEL).sub(at.y).max(0).mul(-0.06))));
  }
  const toward = pow(max(dot(dir, normalize(vec3(water.keyDir.x, max(water.keyDir.y, 0.4).mul(1.4), water.keyDir.z))), 0), 3).mul(1.1).add(0.22);
  return water.sunLight.mul(vec3(0.42, 0.8, 0.78)).mul(lit.div(STEPS)).mul(toward).mul(1.7).mul(float(1).sub(kind.z.mul(0.7)));
};

export function createDepthsMaterial() {
  const shade = Fn(() => {
    const t = windTime;
    const uv = onScreen(screenUV.add(vec2(sin(screenUV.y.mul(21).add(t.mul(1.7))), sin(screenUV.x.mul(17).add(t.mul(1.3)))).mul(0.0022))).toVar();
    const bed = cameraWorldMatrix.mul(vec4(getViewPosition(uv, depthBehind(uv).r, cameraProjectionMatrixInverse), 1)).xyz.toVar();
    const ray = bed.sub(cameraPosition).toVar();
    const reach = length(ray).toVar();
    const dir = ray.div(reach).toVar();
    const kind = waterKind(cameraPosition.xz).xyz.toVar();
    // Looking up, the water ends at the surface.
    const up = select(dir.y.greaterThan(0.001), float(SEA_LEVEL).sub(cameraPosition.y).max(0.05).div(dir.y.max(0.001)), float(1e4));
    const len = min(reach, up).toVar();
    const web = caustics(bed, 0.7).mul(smoothstep(0, 1.5, float(SEA_LEVEL).sub(bed.y))).mul(exp(float(SEA_LEVEL).sub(bed.y).max(0).mul(-0.09)));
    // The sun's own glint on a bed is the surface's to give, and it has given it.
    const bare = colourBehind(uv).rgb.toVar(), raw = bare.mul(min(float(1), float(0.85).div(max(luminance(bare), 0.001))));
    const sunk = float(SEA_LEVEL).sub(bed.y).max(0);
    const seen = mix(raw, vec3(luminance(raw)).mul(vec3(0.9, 1.03, 1.06)), smoothstep(0, 3, sunk.add(len.mul(0.4))).mul(0.1)).mul(web.mul(1.3).add(0.92));
    // What is within reach keeps its colours, as it does by a diver's lamp: the water takes them from there on.
    const past = len.mul(len).div(len.add(5)).toVar();
    const through = exp(loss(kind).mul(past).negate()).mul(exp(sunk.mul(vec3(-0.045, -0.03, -0.028)))).toVar(); // the light came down through it first
    const glow = glowAlong(kind, dir);
    // Where the look ends at the surface, that carries them (createUndersideMaterial) and is drawn over this.
    const shafts = vec3(0).toVar();
    If(reach.lessThan(up.mul(1.25)), () => { shafts.assign(shaftsAlong(kind, dir, len)); });
    const color = seen.mul(through).add(glow.mul(vec3(1).sub(exp(loss(kind).mul(past).negate())))).add(shafts);
    return vec4(gradable(color), 1);
  });
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false });
  material.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
  material.colorNode = shade();
  // It covers the world without moving with it: keep the world's motion for the temporal filter, and take no part in its mask.
  material.mrtNode = mrt({ velocity: vec4(0) });
  material.name = 'under water';
  return material;
}

export function createUndersideMaterial() {
  const { centre, position, xz } = waterVertex();
  const shade = Fn(() => {
    const t = windTime;
    const shape = waterShape(xz).toVar();
    shape.x.lessThan(-1.6).discard();
    const kind = waterKind(xz).xyz.toVar();
    const look = positionWorld.sub(cameraPosition).toVar();
    const dist = length(look).toVar();
    const dir = look.div(dist).toVar();
    const wp = toWind(xz).toVar();
    const s = texture(water.ripples, wp.div(vec2(13, 17)).sub(vec2(t.mul(0.05), 0))).rg.sub(0.5).mul(0.9)
      .add(texture(water.ripples, wp.div(5.1).sub(vec2(t.mul(0.085), t.mul(0.012)))).rg.sub(0.5).mul(0.6));
    const slope = fromWind(s).mul(mix(0.35, 0.6, kind.x)).add(swell(xz, swellHeight(xz, shape.x, kind.x)).slope).toVar();
    const down = normalize(vec3(slope.x, -1, slope.y));
    const cosI = max(dot(dir, down.negate()), 0).toVar();
    // Snell's window: steeper than about 41 degrees off level the world above shows, bent; past it the surface is a mirror.
    const sin2 = float(1).sub(cosI.mul(cosI)).mul(1.77);
    const open = float(1).sub(smoothstep(0.82, 1.02, sin2)).toVar();
    const nv = cameraViewMatrix.mul(vec4(slope.x, 0, slope.y, 0)).xy;
    const uv = onScreen(screenUV.add(nv.mul(vec2(0.16, -0.16))));
    const above = colourBehindSunk(uv).rgb.mul(vec3(0.86, 1, 0.98));
    const back = reflect(dir, down);
    const mirror = murk(kind).mul(water.sunLight.mul(1.1).add(water.skyLight.mul(1.2))).mul(clamp(back.y.mul(0.6).add(0.85), 0.2, 1))
      .add(vec3(0.5, 0.9, 0.9).mul(water.sunLight).mul(caustics(positionWorld)).mul(0.35));
    const lit = mix(mirror, above, open).toVar();
    const lipped = smoothstep(0.62, 0.9, sin2).mul(open).mul(0.5);
    lit.addAssign(water.sunLight.mul(lipped).mul(vec3(0.45, 0.8, 0.8)));
    // The water between is the eye's own, as in the sheet over the screen: with the surface's, the two met in a line at the horizon.
    const here = waterKind(cameraPosition.xz).xyz.toVar(), through = exp(loss(here).mul(dist).negate());
    return vec4(gradable(lit.mul(through).add(glowAlong(here, dir).mul(vec3(1).sub(through))).add(shaftsAlong(here, dir, dist))), 1);
  });
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: true, side: THREE.BackSide, fog: false });
  material.positionNode = position;
  material.colorNode = shade();
  material.mrtNode = sheetTargets(-1);
  material.userData.centre = centre;
  material.name = 'water from beneath';
  return material;
}
