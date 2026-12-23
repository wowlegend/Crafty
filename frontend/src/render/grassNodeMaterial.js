import {
  Fn, uniform, uniformArray, attribute, vec2, vec3, vec4, float, sin, cos, fract, dot, length, normalize, mix, select, clamp, max, min, pow, sqrt,
  smoothstep, positionGeometry, cross, If, Loop, int,
} from 'three/tsl';
import * as THREE from 'three';
import { BEND_SLOTS, INACTIVE as BEND_IDLE } from '../game/grassBend.js';
import { GRASS_MAX } from '../world/coverTile.js';
import { PATCH, WAKE } from './grassPatch.js';
import { windAt, windTime } from './windNode.js';
import { coverReader, groundNormal, landUnderGrass, coverVaryings, CoverNodeMaterial, eye } from './coverNodes.js';

// The grass (render/grassPatch.js lays its blades out, render/GroundCover.jsx draws them): every blade is placed, grown,
// bent and coloured in the vertex stage from the ground's own textures, so the field costs the CPU a list of patches.

/** A blade's half-width at its root, metres. */
const HALF_WIDTH = 0.021;
/** How far a body presses the grass aside, metres. */
export const PRESS_RADIUS = 1.5;

const hash2 = (p) => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453));

/** `u`: { near, end, slots }: the density's full reach, where the grass ends, and the bodies pressing it. */
export function createGrassNodeMaterial(textures) {
  const read = coverReader(textures);
  const slots = Array.from({ length: BEND_SLOTS + WAKE }, () => new THREE.Vector4(BEND_IDLE, BEND_IDLE, BEND_IDLE, 1));
  const u = { near: uniform(12), end: uniform(72) };
  const bodies = uniformArray(slots, 'vec4');

  const place = Fn(() => {
    const side = positionGeometry.x, t = positionGeometry.y, rank = positionGeometry.z;
    const foot = attribute('aFoot', 'vec4'), hashes = attribute('aHash', 'vec2');
    const patch = attribute('aPatch', 'vec2');
    // Each patch turns its tufts' numbers its own way, so no two read as the same patch.
    const own = hash2(patch.div(PATCH).mod(97));
    const tuft = fract(hashes.x.add(own.x)).toVar();
    const blade = fract(hashes.y.add(own.y)).toVar();
    const xz = patch.add(foot.xy).toVar();
    const away = xz.sub(eye.xz);
    const d = length(away).toVar();

    const shape = read.shape(xz).toVar();
    const tip = read.tip(xz).toVar();
    const root = read.root(xz).toVar();
    const land = landUnderGrass(root.rgb, tip.rgb, shape, d).toVar();
    // Tussocks: where the ground is dry or cold whole tufts are missing, and the ones that stand stand full.
    const stands = smoothstep(0, 0.16, shape.w.mul(1.15).sub(mix(blade, tuft, root.w)));
    const share = pow(clamp(u.near.div(max(d, 0.01)), 0, 1), 1.45).toVar();
    const thin = clamp(share.sub(rank).mul(9).add(select(d.lessThan(u.near), float(1), float(0))), 0, 1);
    const edge = float(1).sub(smoothstep(u.end.mul(0.8), u.end, d.add(blade.mul(4))));
    const grow = stands.mul(thin).mul(edge).mul(smoothstep(0.25, 0.9, d)).toVar();
    const high = shape.z.mul(GRASS_MAX).mul(mix(0.62, 1.2, tuft)).mul(mix(0.7, 1.12, blade)).mul(grow).toVar();

    const up = groundNormal(shape).toVar();
    // A blade leans out of its tuft and round it, each at its own heading.
    const turn = blade.mul(6.2831853).add(tuft.mul(11));
    const out = foot.zw.div(max(length(foot.zw), 0.02));
    const lean2 = normalize(mix(vec2(cos(turn), sin(turn)), out, 0.45).add(vec2(0.0001, 0))).toVar();
    const wind = windAt(xz).toVar();
    const flutter = sin(windTime.mul(5.5).add(blade.mul(31)).sub(dot(xz, wind.xy).mul(1.4))).mul(wind.z);
    const lean = lean2.mul(mix(0.2, 0.5, fract(blade.mul(7.3))))
      .add(wind.xy.mul(wind.z.mul(0.85).add(0.04)))
      .add(vec2(wind.y.negate(), wind.x).mul(flutter.mul(0.14))).toVar();
    // Bodies press the grass down and away.
    const ground = read.height(xz).toVar();
    const pressed = float(0).toVar();
    If(d.lessThan(26), () => {
      Loop({ start: int(0), end: int(BEND_SLOTS + WAKE), type: 'int', condition: '<' }, ({ i }) => {
        const b = bodies.element(i);
        const off = xz.sub(b.xz);
        const near = length(off);
        // A body in the cave below or in the air above leaves the grass alone.
        const level = float(1).sub(smoothstep(1.6, 3, b.y.sub(ground).abs()));
        const push = clamp(float(PRESS_RADIUS).sub(near).div(PRESS_RADIUS), 0, 1).mul(level).mul(b.w).toVar();
        lean.addAssign(off.div(max(near, 0.05)).mul(push.mul(push).mul(2.6)));
        pressed.assign(max(pressed, push.mul(push)));
      });
    });
    // The bent blade keeps its length: what it reaches sideways it loses in height.
    const reach = min(length(lean), 1.9).toVar();
    const flat = reach.div(sqrt(reach.mul(reach).add(1))).toVar();
    const rise = sqrt(max(float(1).sub(flat.mul(flat)), 0.02));
    const dir = lean.div(max(length(lean), 0.001)).toVar();
    const along = vec3(dir.x, 0, dir.y).mul(flat).toVar();
    const h = high.mul(float(1).sub(pressed.mul(0.45)));
    // A curve that leaves the ground upright and arrives at the lean.
    const bow = t.mul(t);
    const centre = vec3(xz.x, ground.sub(0.05), xz.y)
      .add(up.mul(h.mul(t).mul(mix(float(1), rise, t))))
      .add(along.mul(h.mul(bow)));

    // Turned to the eye enough that no blade is ever seen edge on, and wider with distance as there are fewer of them.
    const across = vec2(away.y.negate(), away.x).div(max(d, 0.01));
    const own2 = vec2(lean2.y.negate(), lean2.x);
    const faced = select(dot(own2, across).lessThan(0), own2.negate(), own2);
    const wide = normalize(mix(faced, across, smoothstep(4, 22, d).mul(0.65).add(0.3))).toVar();
    const w = float(HALF_WIDTH).mul(mix(0.75, 1.35, fract(blade.mul(3.7)))).mul(pow(share, -0.64)).mul(smoothstep(0, 0.25, grow)).mul(mix(0.4, 1.12, smoothstep(0.03, 0.55, high)));
    const taper = pow(max(float(1).sub(t), 0), 0.62).mul(t.mul(0.5).add(0.85));
    const p = centre.add(vec3(wide.x, 0, wide.y).mul(side.mul(w).mul(taper)));

    // COLOUR. The foot is the turf's; the tip takes the light. A gust pales the blades it lays over.
    const { albedo, normal, world, fx } = coverVaryings;
    const gust = smoothstep(0.12, 0.55, wind.z).mul(t.mul(t));
    const warmth = mix(0.86, 1.12, tuft).mul(mix(0.92, 1.08, blade));
    const high2 = mix(tip.rgb.mul(warmth), tip.rgb.mul(1.22).add(vec3(0.05, 0.05, 0.02)), gust.mul(0.55));
    const body = mix(land, high2, smoothstep(0, 0.8, t));
    // The last stretch turns to the ground's own colour, so the field ends without an edge.
    albedo.assign(mix(body, land, smoothstep(u.end.mul(0.5), u.end.mul(0.95), d)));
    // Lit as the hillside it covers, with a little of the blade's own roundness near the eye.
    const face = normalize(cross(vec3(wide.x, 0, wide.y), along.add(up.mul(rise))));
    const toEye = select(dot(face.xz, away).greaterThan(0), face.negate(), face);
    const round = normalize(toEye.add(vec3(wide.x, 0, wide.y).mul(side.mul(0.7))));
    normal.assign(normalize(mix(up, round, float(1).sub(smoothstep(6, 34, d)).mul(0.24).mul(t.mul(0.7).add(0.3)))));
    world.assign(p);
    const sap = mix(float(1), float(0.55), tip.w);
    fx.assign(vec4(sap.mul(t.mul(0.85).add(0.1)), t.mul(t).mul(gust.mul(1.6).add(0.35)), mix(float(0.68), float(1), smoothstep(0, 0.6, t)), 0));
    return p;
  });

  const material = new CoverNodeMaterial('grass', place);
  material.userData = { u, slots, eye };
  return material;
}
