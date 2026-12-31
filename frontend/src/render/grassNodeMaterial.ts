import {
  Fn, uniform, uniformArray, attribute, vec2, vec3, vec4, float, sin, cos, fract, dot, length, normalize, mix, select, clamp, max, min, pow, sqrt,
  smoothstep, positionGeometry, cross, normalLocal, If, Loop, int, varyingProperty,
} from 'three/tsl';
import * as THREE from 'three';
import type { Node } from 'three/webgpu';
import type { CoverMap } from './coverMap.ts';
import type { Vec2, Vec3, Vec4 } from '../types/nodes.ts';
import { BEND_SLOTS, INACTIVE as BEND_IDLE } from '../game/grassBend.ts';
import { GRASS_MAX } from '../world/coverTile.ts';
import { PATCH, WAKE, THIN } from './grassPatch.ts';
import { stirredAt, windTime } from './windNode.ts';
import { WIND_DIR } from './wind.ts';
import { sight } from './seeThroughNode.ts';
import { coverReader, groundNormal, landUnderGrass, coverVaryings, CoverNodeMaterial, eye } from './coverNodes.ts';

// The grass (render/grassPatch.ts lays its blades out, render/GroundCover.tsx draws them): every blade is placed, grown,
// bent and coloured in the vertex stage from the ground's own textures, so the field costs the CPU a list of patches.

/** A blade's half-width at its root, metres. */
const HALF_WIDTH = 0.0135;
/** How the blades thin with distance (grassPatch.ts bladeShare), and how each widens to cover for the rest. */
const WIDEN = -0.58;
/** How far a body presses the grass aside, metres. */
const PRESS_RADIUS = 1.5;

/** Ripe seed, linear. */
const SEED = vec3(0.62, 0.52, 0.31);
/** Across the blade (-1 to 1), up it (0 to 1), and whether it is a stem. */
const vBlade = varyingProperty('vec3', 'vBlade');

const hash2 = (p: Vec2) => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453));

/** `u`: { near, end, slots }: the density's full reach, where the grass ends, and the bodies pressing it. */
export function createGrassNodeMaterial(textures: CoverMap['textures']) {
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
    const share = pow(clamp(u.near.div(max(d, 0.01)), 0, 1), THIN).toVar();
    // None stands before the lens, and round one that stands behind the player none for two metres.
    const behind = sight.w;
    // A blade sinks away over the last quarter of its share, however small the share has become.
    const thin = clamp(float(1).sub(rank.div(max(share, 1e-3))).mul(4).add(select(d.lessThan(u.near), float(1), float(0))), 0, 1);
    const edge = float(1).sub(smoothstep(u.end.mul(0.8), u.end, d.add(blade.mul(4))));
    const grow = stands.mul(thin).mul(edge).mul(smoothstep(mix(float(0.25), float(0.6), behind), mix(float(0.9), float(2), behind), d)).toVar();
    // What a meadow is made of besides blades: here and there, thicker in some stretches than in others, a tall thin stem
    // with a seed head; and low down, the broad short leaves of clover and plantain.
    const field = sin(xz.x.mul(0.083).add(sin(xz.y.mul(0.061)).mul(2.1))).mul(sin(xz.y.mul(0.097).add(sin(xz.x.mul(0.047)).mul(1.7)))).toVar();
    const lot = fract(blade.mul(57.31).add(tuft.mul(3.1))).toVar();
    const lush = smoothstep(0.12, 0.34, shape.z).toVar();
    const stem = lot.lessThan(smoothstep(-0.5, 0.9, field).mul(0.17).add(0.035).mul(lush)).toVar();
    const broad = lot.greaterThan(0.9).and(stem.not()).toVar();
    // Afar, where a blade stands for many, a broad leaf would be a slab.
    const leafless = smoothstep(7, 18, d).toVar();
    const high = shape.z.mul(GRASS_MAX).mul(mix(0.55, 1.3, tuft)).mul(mix(0.6, 1.15, blade)).mul(grow)
      .mul(select(stem, float(1.6), select(broad, mix(float(0.4), float(1), leafless), float(1)))).toVar();

    const up = groundNormal(shape).toVar();
    // A blade leans out of its tuft and round it, each at its own heading.
    const turn = blade.mul(6.2831853).add(tuft.mul(11));
    const out = foot.zw.div(max(length(foot.zw), 0.02));
    const lean2 = normalize(mix(vec2(cos(turn), sin(turn)), out, 0.45).add(vec2(0.0001, 0))).toVar();
    const wind = stirredAt(xz).toVar();
    const flutter = sin(windTime.mul(5.5).add(blade.mul(31)).sub(dot(xz, vec2(...WIND_DIR)).mul(0.5))).mul(wind.z);
    const lean = lean2.mul(mix(0.16, 0.95, pow(fract(blade.mul(7.3)), 1.7)).mul(select(stem, float(0.35), select(broad, mix(float(1.6), float(1), leafless), float(1)))))
      .add(wind.xy.mul(wind.z.mul(0.85).add(0.04)))
      .add(vec2(wind.y.negate(), wind.x).mul(flutter.mul(0.14))).toVar();
    // Bodies press the grass down and away.
    const ground = read.height(xz).toVar();
    const pressed = float(0).toVar();
    If(d.lessThan(26), () => {
      Loop({ start: int(0), end: int(BEND_SLOTS + WAKE), type: 'int', condition: '<' }, ({ i }) => {
        const b = bodies.element(i) as Node as Vec4;
        const off = xz.sub(b.xz);
        const near = length(off);
        // A body in the cave below or in the air above leaves the grass alone.
        const level = float(1).sub(smoothstep(1.6, 3, b.y.sub(ground).abs()));
        // More than one is a wider bed, and no harder pressed: a blade pressed past flat would grow down into the ground.
        const bed = max(b.w, 1).mul(PRESS_RADIUS);
        const push = clamp(bed.sub(near).div(bed), 0, 1).mul(level).mul(min(b.w, 1)).toVar();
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
    const w = float(HALF_WIDTH).mul(mix(0.75, 1.35, fract(blade.mul(3.7)))).mul(pow(share, WIDEN)).mul(smoothstep(0, 0.25, grow)).mul(mix(0.45, 1.12, smoothstep(0.03, 0.55, high)))
      .mul(select(broad, mix(float(2.1), float(1), leafless), float(1)));
    // A blade is widest a third of the way up; a stem is a thread that swells into its seed head.
    const head = smoothstep(0.62, 0.8, t).mul(smoothstep(1.02, 0.86, t)).toVar();
    const taper = select(stem, head.mul(0.42).add(0.2), pow(max(float(1).sub(t), 0), 0.7).mul(t.mul(1.25).add(0.75)));
    const p = centre.add(vec3(wide.x, 0, wide.y).mul(side.mul(w).mul(taper)));

    // COLOUR. The foot is the turf's; the tip takes the light. A gust pales the blades it lays over.
    const { albedo, normal, world, fx } = coverVaryings;
    const gust = smoothstep(0.12, 0.55, wind.z).mul(t.mul(t));
    // Stretches of the meadow run yellower or bluer, tuft differs from tuft, and a blade in fifteen has gone to straw.
    const warmth = vec3(0.84, 0.88, 0.66).add(vec3(0.26, 0.05, -0.16).mul(field.mul(0.55).add(tuft.sub(0.5).mul(0.9)))).mul(mix(0.8, 1.16, blade)).toVar();
    const straw = select(fract(blade.mul(131.7)).lessThan(0.065), float(0.6), float(0)).mul(tip.w.oneMinus());
    const live2 = mix(tip.rgb.mul(warmth), vec3(0.6, 0.5, 0.22), straw).toVar();
    live2.assign(mix(live2, select(stem, mix(tip.rgb, SEED, smoothstep(0.45, 0.75, t)), tip.rgb.mul(vec3(0.62, 0.82, 0.7))), select(stem, float(0.9), select(broad, float(0.8), float(0)))));
    const high2 = mix(live2, live2.mul(1.25).add(vec3(0.05, 0.05, 0.02)), gust.mul(0.55));
    const body = mix(land, high2, smoothstep(0, 0.8, t));
    // The last stretch turns to the ground's own colour, so the field ends without an edge.
    albedo.assign(mix(body, land, smoothstep(u.end.mul(0.5), u.end.mul(0.95), d)));
    // Lit as the hillside it covers, with a little of the blade's own roundness near the eye.
    const face = normalize(cross(vec3(wide.x, 0, wide.y), along.add(up.mul(rise))));
    const toEye = select(dot(face.xz, away).greaterThan(0), face.negate(), face);
    const round = normalize(toEye.add(vec3(wide.x, 0, wide.y).mul(side.mul(0.7))));
    normalLocal.assign(up); // the hill's own plane, which the sun's shadow is measured against
    normal.assign(normalize(mix(up, round, float(1).sub(smoothstep(6, 34, d)).mul(0.24).mul(t.mul(0.7).add(0.3)))));
    vBlade.assign(vec3(side, t, select(stem, float(1), float(0))));
    world.assign(p);
    const sap = mix(float(1), float(0.55), tip.w);
    fx.assign(vec4(sap.mul(t.mul(0.85).add(0.1)), t.mul(t).mul(gust.mul(1.6).add(0.35)), mix(float(0.68), float(1), smoothstep(0, 0.6, t)), 0));
    return p;
  });

  // Close by, a blade shows the rib it is folded on and its fine length-wise veins, and a seed head its grains.
  const paint = (c: Vec3) => {
    const near = float(1).sub(smoothstep(3, 14, length(coverVaryings.world.sub(eye))));
    const across = vBlade.x.abs();
    const rib = mix(float(1.2), float(1), smoothstep(0.05, 0.22, across)).mul(sin(vBlade.x.mul(19)).mul(0.06).add(1)).mul(across.mul(0.16).oneMinus().add(0.05));
    const grain = sin(vBlade.y.mul(120).add(vBlade.x.abs().mul(4))).mul(0.24).mul(float(1).sub(smoothstep(0.8, 2.4, length(coverVaryings.world.sub(eye))))).add(1);
    return c.mul(mix(float(1), select(vBlade.z.greaterThan(0.5), mix(float(1), grain, smoothstep(0.6, 0.7, vBlade.y)), rib), near));
  };
  const material = new CoverNodeMaterial('grass', place, paint);
  Object.assign(material.userData, { u, slots, eye, leafy: true });
  return material;
}
