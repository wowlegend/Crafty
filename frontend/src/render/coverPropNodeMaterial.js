import {
  Fn, uniform, attribute, vec2, vec3, vec4, float, sin, cos, fract, dot, length, normalize, mix, select, max, smoothstep, sqrt, cross, positionGeometry,
} from 'three/tsl';
import { windAt, windTime } from './windNode.js';
import { coverReader, coverVaryings, CoverNodeMaterial, eye, nightShare } from './coverNodes.js';

// The one material of everything that stands on the land besides grass (render/coverModels.js): each thing is turned,
// leaned, tinted and swayed in the vertex stage from the twelve floats the terrain worker gave it (world/coverKinds.js
// PROP_STRIDE), and shrinks away over the last of its kind's reach.

export function createCoverPropNodeMaterial(textures) {
  const read = coverReader(textures);
  const reach = uniform(60).onObjectUpdate(({ object }) => object.userData.reach);
  const drape = uniform(0).onObjectUpdate(({ object }) => object.userData.drape);
  const share = uniform(1).onObjectUpdate(({ object }) => object.userData.share);

  const place = Fn(() => {
    const at = attribute('iAt', 'vec4'), stand = attribute('iStand', 'vec4'), dye = attribute('iDye', 'vec4');
    const paint = attribute('color', 'vec4'), fx = attribute('aFx', 'vec4');
    const seed = stand.w;
    const d = length(at.xz.sub(eye.xz)).add(seed.mul(5)).toVar();
    const grow = float(1).sub(smoothstep(reach.mul(0.84), reach, d)).mul(select(seed.lessThanEqual(share), float(1), float(0)));
    const size = at.w.mul(grow).toVar();

    const up = vec3(stand.y, sqrt(max(float(1).sub(dot(stand.yz, stand.yz)), 0.05)), stand.z).toVar();
    const right = normalize(cross(up, vec3(sin(stand.x), 0, cos(stand.x)))).toVar();
    const ahead = cross(right, up).toVar();
    const turn = (v) => right.mul(v.x).add(up.mul(v.y)).add(ahead.mul(v.z));
    const local = positionGeometry.mul(size).toVar();
    const p = at.xyz.add(turn(local)).toVar();

    // Leaves and pebbles lie on the ground under each of their corners, not on the one under their middle.
    p.y.assign(mix(p.y, read.height(p.xz).add(local.y).add(size.mul(0.035)), drape));

    const wind = windAt(at.xz).toVar();
    const quick = sin(windTime.mul(4.6).add(seed.mul(40)).add(dot(p.xz, vec2(2.3, 1.9))));
    const sway = fx.x.mul(at.w).toVar();
    p.xz.addAssign(wind.xy.mul(wind.z.mul(0.95)).add(vec2(wind.y.negate(), wind.x).mul(quick.mul(wind.z).mul(0.22))).mul(sway));
    p.y.subAssign(sway.mul(wind.z).mul(wind.z).mul(0.18));

    const { albedo, normal, world, fx: light } = coverVaryings;
    const tip = read.tip(at.xz).rgb, land = read.root(at.xz).rgb.toVar();
    const varied = float(0.9).add(fract(seed.mul(13.7)).mul(0.2));
    const own = paint.rgb.mul(mix(vec3(1), dye.rgb, paint.w)).mul(varied).toVar();
    // Moss, snow or blown sand on what faces up, and the foot of a stone or a log sunk in the land's own colour.
    const lies = fx.w.mul(dye.w);
    const foot = float(1).sub(smoothstep(-0.02, 0.2, local.y)).mul(dye.w).mul(0.55);
    albedo.assign(mix(own, mix(land, tip, 0.25), max(lies, foot)));
    normal.assign(turn(attribute('normal', 'vec3')));
    world.assign(p);
    light.assign(vec4(fx.y, fx.y.mul(0.35), 1, fx.z.mul(nightShare).mul(2.6)));
    return p;
  });

  const material = new CoverNodeMaterial('cover props', place);
  material.userData = { eye };
  return material;
}
