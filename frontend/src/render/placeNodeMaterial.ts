import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, If, attribute, varying, mat3, uniform, uniformArray, texture, vec2, vec3, vec4, float, int, sin, atan, fract, dot, length, mix, max, min, clamp, smoothstep, abs,
  cross, normalize, sign, select, cameraViewMatrix, cameraWorldMatrix, positionGeometry, positionLocal, positionView, normalGeometry, normalLocal, normalViewGeometry, modelWorldMatrix,
  cameraPosition, dFdx, dFdy, time, step, refract, pow, exp,
} from 'three/tsl';
import * as THREE from 'three';
import { landGradeNode, cloudShadeNode } from './landNodes.ts';
import { skyFrameRef, sunDirRef, moodRef } from './mood.ts';
import { windAt } from './windNode.ts';
import { burnsAt, hearthGlow, lampLight, lampsNight as night } from './lampLight.ts';
import { HUB_FIRE } from '../world/hubLayout.ts';
import { HEARTH_Y } from '../world/homeAnchor.ts';
import { opens } from './seeThroughNode.ts';
import { wearGold } from './mendedGoldNode.ts';
import { placeSurfaces, onPlaceSurfaces } from './placeSurfaces.ts';
import { cloths } from '../world/farLandMaps.ts';
import { lampsInWet, rings, veiled, wetBy } from './wetStreet.ts';
import type { Node } from 'three/webgpu';
import type { Float, Tint, Vec3, Vec4 } from '../types/nodes.ts';

// The built places' look (the landmarks and the Hearth; scripts/art/placekit.py makes the models). The vertex colour holds
// the paint and the baked shade, and says which photographed surface (render/placeSurfaces.ts) a part is made of; the
// photograph brings the grain of the wood, the pores of the plaster, the pits of the stone, and the light they catch.
// Moss, snow or sand lies on what faces up, by the land it stands in; what gives light glows by night or once relit; and
// the wind moves cloth and leaves.

// How each surface is laid, by LAYER: metres to a tile, how deep its relief, its mean roughness, how much of the photo shows.
const LAID: [metres: number, deep: number, rough: number, shows: number][] = [
  [1.15, 1.0, 0.72, 0.85], [2.2, 0.9, 0.86, 0.8], [1.5, 0.85, 0.84, 0.9], [5.2, 1.0, 0.86, 0.95],
  [1.1, 1.3, 0.92, 1.0], [0.5, 1.0, 0.95, 0.7], [0.9, 0.7, 0.5, 0.85], [1.2, 1.1, 0.95, 1.0],
  [1.5, 1.1, 0.9, 1.0], [0.85, 1.1, 0.7, 0.9], ...Array.from({ length: 6 }, (): [number, number, number, number] => [4, 0, 0.8, 0]),
];
/** A course of a landmark's wall, metres. */
const COURSE = 1.3;
/** The floor of the Hearth, metres up. */
const HEARTH_FOOT = HEARTH_Y + 1;
const IRON = 6, MOSS = 7, ROCK = 2, CLIFF = 3, BARK = 4;

const hash3 = (p: Vec3) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
/** Weather on a wall: blotches some three metres wide in x, flecks of half a metre in y, about -1 to 1 each. The painter's cloth (world/farTextures.ts)
 *  read aslant, so that no wall looks along its threads. */
const blotches = (p: Vec3) => { const c = texture(cloths.cloth, vec2(p.x.sub(p.y.mul(0.71)), p.z.sub(p.y.mul(0.83))).div(13.5)); return vec2(c.r, c.b).sub(0.5).mul(vec2(2.4, 2.2)); };
/** Where rain runs down it, the same. */
const runs = (p: Vec3) => texture(cloths.cloth, vec2(p.x.add(p.z.mul(0.83)).div(21), p.y.div(190).add(p.z.sub(p.x).div(97)))).b.sub(0.5).mul(2.2);

const COLD = new THREE.Color('#A9C4E4');
const SNOW = new THREE.Color('#E9EFF7');
const SAND = new THREE.Color('#E2C48C');

const sunDir = uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, n) => { n.value.copy(sunDirRef.current); });
const keyColour = uniform(new THREE.Color()).onFrameUpdate((_, n) => { const f = skyFrameRef.current; n.value.copy(f.keyColor).multiplyScalar(f.keyIntensity); });
const keyDir = uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, n) => { n.value.fromArray(skyFrameRef.current.keyDir).normalize(); });
const mood = uniform(0).onFrameUpdate(() => moodRef.current);
const own = (name: string, fallback: number) => uniform(fallback).onObjectUpdate(({ object }) => object?.userData[name] ?? fallback);
const ownFour = (name: string) => uniform(new THREE.Vector4()).onObjectUpdate(({ object }, n) => { n.value.fromArray(object?.userData[name] ?? NONE); }) as unknown as Vec4;
const NONE = [0, 0, 0, 0];
const ownColour = (name: string, fallback: string) => uniform(new THREE.Color(fallback)).onObjectUpdate(({ object }, n) => { n.value.set(object?.userData[name] ?? fallback); }) as unknown as Tint;

/**
 * A node material for a built place. Each object sets, in userData: `lit` (0 a sleeping light, 1 relit), `moss` (colour), `mossAmount`, `snow`, `sand` (shares);
 * and for one whose walls are laid in courses, `laid`: how many stones go round it (-1 where its walls are flat, -2 for a colossus) and from what height, and `axis`, the
 * middle they go round: where it is at the ground, and how far it has gone 58 m up. `star`: where its star sleeps, and half how wide the stone round it is. `lamps` true
 * reads the `lamp` attribute: the lanterns' and the fire's light lying on the walls (HubModels bakes it).
 */
export function createPlaceNodeMaterial({ lamps = false, opens: open = false, side = THREE.FrontSide }: { lamps?: boolean; /** Round the hero, where it stands between them and the lens. */ opens?: boolean; side?: THREE.Side } = {}) {
  const laidAt = lamps; // the village's parts each carry their own frame; a landmark's stone is one mass
  const lit = own('lit', 0);
  const mossAmount = own('mossAmount', 0);
  const snow = own('snow', 0);
  const sand = own('sand', 0);
  const moss = ownColour('moss', '#7F9E45');
  const leaves = ownColour('leaves', '#8FB24A'), grown = own('grown', 0);
  const mended = own('mended', 0), torn = own('torn', 0);
  const laidUp = ownFour('laid'), axis = ownFour('axis'), star = ownFour('star');

  const paint = varying(attribute('color', 'vec4'), 'vPaint');
  const fx = varying(attribute('fx', 'vec4'), 'vFx');
  const rest = varying(modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz, 'vRest');
  const up = varying(modelNormalMatrixUp(), 'vUp');
  const height = varying(positionGeometry.y, 'vHeight');

  // WIND. What hangs or grows leans down the wind and shivers on it; what floats (a relit light) breathes.
  const aFx = attribute('fx', 'vec4');
  const worldRest = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz;
  const w = windAt(worldRest.xz);
  const k = aFx.z;
  const phase = worldRest.x.mul(1.3).add(worldRest.z.mul(1.7)).add(worldRest.y.mul(1.1));
  const flutter = sin(time.mul(5.2).sub(phase)).mul(0.55).add(sin(time.mul(8.3).sub(phase.mul(1.9))).mul(0.3));
  const lean = w.xy.mul(w.z).mul(k).mul(k).mul(1.5);
  const across = vec2(w.y.negate(), w.x).mul(flutter).mul(w.z).mul(k).mul(0.42);
  const push = vec3(lean.x.add(across.x), flutter.mul(k).mul(w.z).mul(0.12).add(w.z.mul(k).mul(k).mul(0.35)), lean.y.add(across.y));
  const floats = step(0.9, aFx.w).mul(sin(time.mul(0.8).add(worldRest.x)).mul(0.22));
  // Into the model's own frame: a place is only ever turned about Y and never scaled.
  const c = modelWorldMatrix.element(0).x;
  const s = modelWorldMatrix.element(0).z.negate();
  const local = vec3(push.x.mul(c).sub(push.z.mul(s)), push.y.add(floats), push.x.mul(s).add(push.z.mul(c)));

  const far = varying(positionView.z.negate(), 'vFar');
  const surfaceId = varying(attribute('fx', 'vec4').x.mul(255), 'vSurface').add(0.5).floor();
  const stone = surfaceId.div(16).floor().div(15);
  const layer = surfaceId.mod(16);
  const laid = uniformArray(LAID.map((v) => new THREE.Vector4(...v)), 'vec4');
  const at = varying(laidAt ? attribute('loc', 'vec3') : positionGeometry, 'vLaid');

  const photo = texture(placeSurfaces.color), relief = texture(placeSurfaces.relief);
  onPlaceSurfaces(() => { photo.value = placeSurfaces.color; relief.value = placeSurfaces.relief; });

  /** The surface's own colour over its mean, the way its relief turns the normal (view space) and its roughness, once a pixel. */
  const look = Fn(() => {
    const bark = layer.equal(BARK); // a standing trunk's ridges run up it, not along x
    const p = (laidAt ? at : select(bark, at.yxz, at)).toVar();
    const px = dFdx(p).toVar(), py = dFdy(p).toVar();
    const n = normalize(normalViewGeometry).toVar();
    const vx = dFdx(positionView).toVar(), vy = dFdy(positionView).toVar();
    // Which way each metre of the photograph runs over the surface as it is seen (Mikkelsen's surface gradient).
    const r1 = cross(vy, n).toVar(), r2 = cross(n, vx).toVar();
    const det = dot(vx, r1).toVar();
    const inv = sign(det).div(max(abs(det), 1e-9)).toVar();
    const along = (a: Float, b: Float) => r1.mul(a).add(r2.mul(b)).mul(inv);
    const gx = along(px.x, py.x).toVar(), gy = along(px.y, py.y).toVar(), gz = along(px.z, py.z).toVar();
    // The two axes that see it best share it, sharply.
    // A pixel of a wall one stands at is a tenth of a millimetre: in metres its facet was smaller than the hair added below, and the photograph ran down it in streaks.
    const facet = laidAt ? cross(px.mul(1e4), py.mul(1e4)) : select(bark, varying(normalGeometry, 'vOwnNormal').yxz, varying(normalGeometry, 'vOwnNormal'));
    const way = abs(normalize(facet.add(vec3(0, 0, 1e-6)))).toVar();
    const facetUp = laidAt ? facet : varying(normalGeometry, 'vOwnNormal');
    const least = min(way.x, min(way.y, way.z));
    const w = max(way.sub(least), 0).pow(4).toVar();
    w.divAssign(max(w.x.add(w.y).add(w.z), 1e-5));
    // First: x or else y; second: z or else y. One of the three always has no weight.
    const xFirst = select(w.x.greaterThan(0), float(1), float(0)).toVar();
    const zSecond = select(w.z.greaterThan(0), float(1), float(0)).toVar();
    const wa = mix(w.y, w.x, xFirst).toVar();
    const wb = float(1).sub(wa).toVar();
    const bend = vec3(0).toVar(), tone = vec3(0).toVar(), rough = float(0).toVar();
    const lay = (id: Node<'int'>, tile: Float, amount: Float) => {
      const read = (u: Float, v: Float, gu: Vec3, gv: Vec3, dux: Float, duy: Float, dvx: Float, dvy: Float, weight: Float) => {
        const uv = vec2(u, v).div(tile), ddx = vec2(dux, dvx).div(tile), ddy = vec2(duy, dvy).div(tile);
        const r = relief.sample(uv).depth(id).grad(ddx, ddy).toVar();
        tone.addAssign(photo.sample(uv).depth(id).grad(ddx, ddy).rgb.mul(2).mul(weight));
        rough.addAssign(r.z.mul(weight));
        bend.addAssign(gu.mul(r.x.mul(2).sub(1)).sub(gv.mul(r.y.mul(2).sub(1))).mul(weight).mul(amount));
      };
      If(wa.greaterThan(0.004), () => {
        // Seen along x: (z, y); along y: (x, z).
        const k = xFirst.greaterThan(0.5);
        const pick = <T extends 'float' | 'vec3'>(a: Node<T>, b: Node<T>) => select(k, a, b) as Node<T>;
        read(pick(p.z, p.x), pick(p.y, p.z), pick(gz, gx), pick(gy, gz), pick(px.z, px.x), pick(py.z, py.x), pick(px.y, px.z), pick(py.y, py.z), wa);
      });
      If(wb.greaterThan(0.004), () => {
        // Along z: (x, y), x the grain; along y where x had the first.
        const k = zSecond.greaterThan(0.5);
        const pick = <T extends 'float' | 'vec3'>(a: Node<T>, b: Node<T>) => select(k, a, b) as Node<T>;
        read(p.x, pick(p.y, p.z), gx, pick(gy, gz), px.x, py.x, pick(px.y, px.z), pick(py.y, py.z), wb);
      });
    };
    const own = (laid.element(int(layer)) as Node as Vec4).toVar();
    const shows = own.w.greaterThan(0);
    // A cliff's beds, laid over and over up a round stone, ringed it like a barrel: hewn stone wears plain rock, large.
    If(shows, () => { if (laidAt) lay(int(layer), own.x, own.y); else lay(select(layer.equal(CLIFF), int(ROCK), int(layer)), select(bark, float(6.5), own.x), own.y); }).Else(() => { tone.assign(vec3(1)); rough.assign(own.z); });
    const colour = mix(vec3(1), tone, own.w).toVar();
    const glint = mix(own.z, clamp(own.z.add(rough.sub(0.6).mul(0.5)), 0.2, 1), own.w).toVar();
    // Great stone is broad cracks and beds from afar; close to, its own grain opens.
    if (!laidAt) {
      If(layer.equal(CLIFF).or(bark).and(far.lessThan(70)), () => {
        const close = float(1).sub(smoothstep(35, 70, far));
        tone.assign(vec3(0)); rough.assign(0);
        const before = bend.toVar();
        bend.assign(vec3(0));
        lay(select(bark, int(BARK), int(ROCK)), float(1.7), float(0.8));
        colour.mulAssign(mix(vec3(1), tone, close.mul(0.75)));
        bend.assign(before.add(bend.mul(close)));
      });
      // THE BARK OF A TRUNK AS WIDE AS A HOUSE: ridges as thick as an arm, that part and join again as they go up, with deep furrows between.
      // (A trunk's p is turned: its x goes up.)
      const furrow = float(0).toVar();
      If(bark.and(far.lessThan(260)), () => {
        const deep = (h: Float) => { const c = texture(cloths.cloth, vec2(h.div(15).add(p.x.mul(0.11).add(h.mul(0.2)).sin().mul(0.012)), p.x.div(84).add(h.div(61)))); const wide = texture(cloths.cloth, vec2(h.div(37).add(p.x.mul(0.07).add(h.mul(0.13)).sin().mul(0.01)), p.x.div(175).add(h.div(97)))).b; return smoothstep(0.15, 0, abs(c.b.sub(0.5))).mul(0.55).max(smoothstep(0.17, 0, abs(wide.sub(0.5)))).add(smoothstep(0.16, 0.03, abs(c.r.sub(0.52))).mul(0.3)).min(1); };
        const side = abs(facetUp.xz).pow(vec2(4)).add(1e-4).toVar();
        furrow.assign(mix(deep(p.y), deep(p.z), side.x.div(side.x.add(side.y))).mul(smoothstep(0.95, 0.7, abs(facetUp.y))).mul(smoothstep(260, 110, far)));
        colour.mulAssign(mix(vec3(1.16, 1.12, 1.04), vec3(0.22, 0.2, 0.19), furrow));
        glint.assign(mix(glint, float(1), furrow));
      });
      // WALLS LAID IN COURSES, each stone of its own tone, its edges worn round and the joint between two dark.
      const gap = float(0).toVar();
      // (A colossus is built of blocks as great as a cart, or it is a toy that stands near.)
      // What a round tower stands on, under its first course, is built as one is.
      const legs = laidUp.x.greaterThan(0).and(p.y.lessThan(laidUp.y)).toVar(), from = select(legs, float(2.2), laidUp.y).toVar();
      const colossus = laidUp.x.lessThan(-1.5).or(legs).toVar(), course = select(colossus, float(2.5), float(COURSE)), block = select(colossus, float(4.1), float(2.1));
      If(laidUp.x.notEqual(0).and(layer.equal(CLIFF).or(colossus.and(layer.equal(ROCK)))).and(p.y.greaterThan(from)).and(abs(facetUp.y).lessThan(0.85)).and(far.lessThan(700)), () => {
        const up58 = max(p.y.add(9).div(67), 0), mid = axis.xy.add(axis.zw.mul(up58.pow(1.15))), out = p.xz.sub(mid).toVar(), round = laidUp.x.greaterThan(0).and(legs.not());
        const v = p.y.add(sin(p.y.mul(0.9)).mul(0.22)).div(course).toVar(), row = v.floor().toVar();
        const flat = abs(facetUp.x).greaterThan(abs(facetUp.z)), run = select(round, atan(out.y, out.x).div(Math.PI * 2).mul(laidUp.x), select(flat, p.z, p.x).div(block)).add(row.mul(0.5)).add(hash3(vec3(row, 3, 7)).mul(0.34)).toVar();
        const stoneNo = run.floor().toVar(), wide = select(round, length(out).mul(Math.PI * 2).div(max(laidUp.x, 1)), block);
        const inU = float(0.5).sub(abs(run.sub(stoneNo).sub(0.5))).mul(wide), inV = float(0.5).sub(abs(v.sub(row).sub(0.5))).mul(course);
        const wall = smoothstep(from, from.add(0.4), p.y).mul(smoothstep(0.85, 0.6, abs(facetUp.y))).toVar();
        gap.assign(smoothstep(select(colossus, float(0.13), float(0.15)), 0.015, min(inU, inV).add(colour.y.sub(1).mul(0.06))).mul(wall).mul(float(1).sub(smoothstep(70, select(colossus, float(330), float(190)), far))));
        // (Here and there rain has worn a colossus's stones into one: a net of joints all alike is a drawing of blocks.)
        const worn = sin(p.x.mul(0.43).add(p.y.mul(0.31)).add(sin(p.y.mul(0.53)))).mul(sin(p.z.mul(0.39).sub(p.y.mul(0.27))));
        gap.mulAssign(select(colossus, smoothstep(0.55, -0.1, worn).mul(0.78).add(0.22), float(1)));
        const no = hash3(vec3(select(round, stoneNo.add(laidUp.x.mul(4)).mod(max(laidUp.x, 1)), stoneNo), row, 1));
        colour.mulAssign(mix(vec3(1), mix(vec3(0.8, 0.81, 0.86), vec3(1.16, 1.12, 1.03), no), wall.mul(float(1).sub(smoothstep(300, 700, far)))).mul(gap.mul(gap).mul(0.62).oneMinus()));
      });
      bend.addAssign(along(dFdx(gap), dFdy(gap)).mul(0.07).add(along(dFdx(furrow), dFdy(furrow)).mul(mix(float(0.05), float(0.16), smoothstep(6, 30, far)))));
    }
    return mat3(colour, normalize(n.add(bend)), vec3(glint, 0, 0));
  })();

  // RAIN (wetStreet.ts): a film fills the pores of what faces up, and on the level it stands in pools with the rings of the drops. The way the surface
  // then faces, in view space, and how much of it is pool.
  const wet = wetBy(up);
  const wetted = Fn(() => {
    const n = look.element(1).toVar(), pool = float(0).toVar();
    If(wet.greaterThan(0.01), () => {
      const close = smoothstep(26, 8, far);
      const low = blotches(rest).toVar();
      pool.assign(smoothstep(-0.16, -0.02, low.x.mul(0.6).add(low.y.mul(0.5)).sub(dot(look.element(0), vec3(0.33)).sub(1).mul(0.3))).mul(smoothstep(0.93, 0.985, up)).mul(min(wet.mul(1.8), 1)));
      const ring = rings(rest.xz).mul(close).toVar();
      n.assign(normalize(mix(mix(n, normalize(normalViewGeometry), wet.mul(0.45)), cameraViewMatrix.mul(vec4(ring.x, 1, ring.y, 0)).xyz, pool.mul(0.94))));
    });
    return vec4(n, pool);
  })();

  /** The pits and the worn places of an inlay, about 0.9 in the middle. */
  const pitted = (p: Vec3) => dot(photo.sample(vec2(p.x.add(p.z.mul(0.6)), p.y.add(p.z.mul(0.8))).div(1.9)).depth(int(ROCK)).rgb, vec3(0.6));
  const surface = Fn(() => {
    const p = rest;
    const near = float(1).sub(smoothstep(24, 70, far)).toVar();
    const mid = float(1).sub(smoothstep(160, 420, far)).toVar();
    const glow = fx.y;
    const weather = blotches(p).toVar(), broad = weather.x, brush = weather.y.mul(mid).toVar();
    // The baked shade is half taken back: the sky's own light and the ambient pass find the corners too.
    const col = paint.rgb.mul(paint.rgb).mul(mix(vec3(1.55, 1.5, 1.32), vec3(1), paint.a)).mul(look.element(0)).toVar();
    // GROUND TORN OUT OF THE GROUND (the hanging meadow): turf that hangs over its edge in rags, and under it earth in layers, with the stones and the roots that were in it.
    if (!laidAt) If(torn.greaterThan(0).and(layer.equal(MOSS).or(layer.equal(CLIFF).and(paint.r.greaterThan(paint.b.mul(1.45))))), () => { // (the floor's stone is pale)
      const strand = texture(cloths.cloth, vec2(p.x.add(p.z.mul(0.83)).div(3.1), p.y.div(19).add(p.z.div(7)))).toVar(), blades = texture(cloths.cloth, vec2(p.x.sub(p.z.mul(0.71)).div(0.83), p.y.div(4).add(p.x.add(p.z).div(2.3)))).toVar(), rag = up.add(strand.b.sub(0.5).mul(1.2)).add(blades.b.sub(0.5).mul(mix(float(0.3), float(1.1), near))).toVar();
      const kept = smoothstep(0.3, 0.4, rag).mul(layer.equal(MOSS).select(1, 0)).toVar();
      const bed = sin(p.y.mul(4.3).add(broad.mul(2.4)).add(strand.r.mul(3))).mul(0.5).mul(smoothstep(190, 60, far)).add(0.5), // (from afar a layer is thinner than a point of the picture, and all of them were grain)
        soil = mix(vec3(0.15, 0.082, 0.042), vec3(0.52, 0.31, 0.155), bed.mul(0.55).add(brush.mul(0.25)).add(0.25).clamp(0, 1)).toVar();
      const q = p.div(0.74).add(strand.r.mul(0.5)).toVar(), cell = q.floor().toVar(), one = hash3(cell).toVar(), other = hash3(cell.add(17)).toVar();
      const off = q.sub(cell).sub(0.5).sub(vec3(other, one, other.mul(7).fract()).sub(0.5).mul(0.4)).toVar(), wide = one.mul(0.26).add(0.13), d = length(off.mul(vec3(1, 1.5, 1))).toVar();
      const pebble = smoothstep(wide, wide.sub(0.07), d).mul(step(0.45, other)).mul(near).toVar();
      soil.mulAssign(smoothstep(wide.add(0.12), wide, d).mul(step(0.45, other)).mul(near).mul(0.45).oneMinus());
      soil.assign(mix(soil, mix(vec3(0.36, 0.3, 0.24), vec3(0.72, 0.65, 0.54), one.mul(9).fract()).mul(off.y.div(wide).mul(0.35).add(0.9)), pebble));
      const root = smoothstep(0.03, 0.008, abs(strand.b.sub(0.47))).mul(near).mul(pebble.oneMinus()).mul(0.75);
      soil.assign(mix(soil, vec3(0.62, 0.43, 0.24), root));
      // (Dark where the turf hangs over it.)
      soil.mulAssign(mix(float(0.5), float(1), smoothstep(0.3, 0.02, rag)));
      col.assign(col.mul(mix(vec3(0.42, 0.5, 0.36), vec3(0.95, 0.98, 0.8), blades.r.mul(0.7).add(strand.r.mul(0.5)).sub(0.1).clamp(0, 1))));
      col.assign(mix(soil.mul(mix(float(0.55), float(1), paint.a)).mul(look.element(0)), col, kept));
    });
    // What grows on a landmark takes its land's colour, light where it was painted light.
    if (!laidAt) col.assign(mix(col, leaves.mul(dot(col, vec3(0.3, 0.6, 0.1)).mul(3.4)), step(0.01, fx.z).mul(step(14.5, layer)).mul(grown)));
    // Weather: broad patches lean warm or cool, and rain has drawn dark down the stone.
    col.mulAssign(broad.mul(0.1).add(brush.mul(0.05)).add(1));
    col.mulAssign(mix(vec3(1), vec3(1.05, 1.0, 0.92), clamp(broad, 0, 1)));
    col.mulAssign(mix(vec3(1), vec3(0.94, 0.99, 1.05), clamp(broad.negate(), 0, 1)));
    const run = runs(p).mul(mid);
    col.mulAssign(float(1).sub(smoothstep(0.1, 0.7, run).mul(0.25).mul(stone).mul(float(1).sub(abs(up)))));
    // MOSS on what faces up and in the damp near the ground, thickest in the stone's own hollows.
    const lum = dot(look.element(0), vec3(0.33));
    const edge = broad.mul(0.55).add(brush.mul(0.35)).add(float(1).sub(lum).mul(0.45).mul(near));
    const damp = float(1).sub(smoothstep(0.2, laidAt ? 1.2 : 7, height));
    const m = smoothstep(0.45, 0.7, up.mul(0.56).add(damp.mul(0.34)).add(edge.mul(0.7)).add(mossAmount.sub(1).mul(0.4))).mul(stone).mul(min(mossAmount, 1)).toVar();
    If(m.greaterThan(0.01), () => {
      const tuft = photo.sample(p.xz.add(p.y.mul(0.7)).div(1.3)).depth(int(MOSS)).rgb.mul(2);
      const green = moss.mul(mix(vec3(1), tuft, mix(float(0.35), float(1), near))).mul(mix(vec3(0.6, 0.74, 0.7), vec3(1), paint.a));
      col.assign(mix(col, green, m.mul(0.92)));
    });
    // SAND in every lap, SNOW on every ledge.
    const lap = smoothstep(0.5, 0.72, up.add(edge.mul(0.3)).add(damp.mul(0.25)));
    col.assign(mix(col, vec3(SAND.r, SAND.g, SAND.b).mul(brush.mul(0.12).add(0.95)), lap.mul(sand).mul(0.85)));
    const cap = smoothstep(0.34, 0.5, up.add(edge.mul(0.28)).add(damp.mul(0.1)));
    col.assign(mix(col, vec3(SNOW.r, SNOW.g, SNOW.b).mul(mix(vec3(0.72, 0.82, 1), vec3(1), paint.a)), cap.mul(snow)));
    // An inlay by day is amber glass in its groove, not a painted line; in old stone it is dull bronze until the place is
    // woken, and then the gold of its seams.
    const inlay = paint.rgb.mul(paint.rgb);
    // The bronze is as old as the stone: rubbed bright where hands and weather reach it, green with age out of its pits, and darkest in them.
    const aged = vec3(0.2, 0.105, 0.04).toVar();
    if (!lamps) If(glow.greaterThan(0.05).and(lit.lessThan(1)), () => {
      const pits = pitted(p).toVar();
      aged.assign(mix(mix(vec3(0.2, 0.1, 0.036), vec3(0.86, 0.52, 0.2), smoothstep(0.55, 1.15, pits.add(brush.mul(0.3)))), vec3(0.12, 0.31, 0.2), smoothstep(0.08, 0.4, broad.mul(0.35).add(0.85).sub(pits).add(up.mul(0.1)))));
    });
    const set = lamps ? inlay.mul(mix(vec3(0.62, 0.42, 0.3), vec3(1), night)) : mix(aged, vec3(1, 0.66, 0.24), lit);
    col.assign(mix(col, set, smoothstep(0.05, 0.3, glow)));
    // A light that sleeps is cold glass; relit, it takes its own colour.
    const soul = clamp(fx.w.sub(0.75).mul(8), 0, 1).mul(step(0.05, glow));
    col.assign(mix(col, vec3(COLD.r * 0.05, COLD.g * 0.12, COLD.b * 0.24), soul.mul(float(1).sub(lit))));
    // Wet, it is darker; what is glazed or iron hardly.
    col.mulAssign(mix(float(1), select(layer.equal(IRON), float(0.9), mix(float(0.52), float(0.24), wetted.w)), min(wet.mul(1.6), 1)));
    return landGradeNode(col, mood);
  })();

  // What gives light: always, as the Hearth burns, by night, or once relit (fx.w: 0, a quarter, a half, 1).
  const glowing = Fn(() => {
    const glow = fx.y;
    const own = paint.rgb.mul(paint.rgb);
    const whenNight = float(1).sub(clamp(abs(fx.w.sub(0.5)).mul(8), 0, 1));
    const whenLit = clamp(fx.w.sub(0.75).mul(8), 0, 1);
    const always = float(1).sub(clamp(fx.w.mul(8), 0, 1)).add(float(1).sub(clamp(abs(fx.w.sub(0.25)).mul(8), 0, 1)).mul(hearthGlow));
    const breath = sin(time.mul(1.3).add(rest.x.mul(0.2))).mul(0.12).add(1);
    const burns = lamps ? varying(burnsAt(worldRest.xz), 'vBurns') : float(1);
    // Laid in stone it is a hollow full of light: hottest where one looks into it, and it goes up the lines as slowly as one breathes.
    const hot = lamps ? float(1) : pow(abs(dot(normalize(normalViewGeometry), normalize(positionView))), 3).mul(2.2).add(0.8).mul(sin(time.mul(0.9).sub(height.mul(0.7))).mul(0.3).add(1));
    // Its light comes out of the metal's worn places and hardly out of its pits: lit all alike it was a painted line.
    const pits = float(1).toVar();
    if (!lamps) If(glow.greaterThan(0.05).and(whenNight.greaterThan(0)).and(max(night, lit).greaterThan(0)), () => { pits.assign(smoothstep(0.5, 1.2, pitted(rest)).mul(0.95).add(0.38)); });
    const inlaid = lamps ? own.mul(mix(float(0.16), float(3.0), night.mul(burns))) : mix(own.mul(night.mul(hot)), vec3(0.95, 0.6, 0.23), lit);
    const e = own.mul(always.mul(burns).mul(3.4)).add(inlaid.mul(whenNight).mul(pits)).toVar();
    // The heart of a shrine is a cut stone: deep where one looks along a facet, clear where one looks into it, and no two facets alike. A star sleeps in it, and every
    // facet bends it to a place of its own; its rays reach the edges once it is woken.
    const facet = normalize(cross(dFdx(rest), dFdy(rest))).toVar(), eye = normalize(rest.sub(cameraPosition)).toVar(), into = abs(dot(facet, eye)), cut = sin(dot(facet, vec3(9.1, 14.3, 7.7))).mul(0.5).add(0.5);
    const clear = laidAt ? float(1) : into.mul(into).mul(0.55).add(cut.mul(0.4)).add(into.oneMinus().pow(4).mul(0.5)).add(0.08);
    const cold = mix(vec3(0.05, 0.16, 0.62), vec3(COLD.r, COLD.g, COLD.b), clear).mul(clear), warm = mix(vec3(0.42, 0.265, 0.1), mix(vec3(own.r, own.g.mul(0.5), own.b.mul(0.2)), own, clear).mul(clear.mul(0.9).add(0.1)), step(0.8, glow)); // light laid in a channel is the gold of the seams
    e.addAssign(mix(cold.mul(mix(float(0.3), float(1.35), night)), warm.mul(mix(float(2.4), float(3.6), night)), select(glow.lessThan(0.8), smoothstep(height.sub(1.5), height, mended.mul(29)), float(1)).mul(lit)).mul(whenLit)); // which climbs it as the seams fill
    if (!laidAt) If(whenLit.mul(glow).greaterThan(0.8).and(star.w.greaterThan(0)), () => {
      const inward = refract(eye, facet.mul(sign(dot(facet, eye)).negate()), float(1 / 1.7)).toVar(), to = modelWorldMatrix.mul(vec4(star.xyz, 1)).xyz.sub(rest).toVar(), past = to.sub(inward.mul(dot(to, inward))).div(star.w).toVar(), d = length(past);
      const ray = pow(abs(sin(atan(past.y, dot(past.xz, normalize(vec2(eye.z.negate(), eye.x)))).mul(3).add(cut.mul(6)))), 6).mul(exp(d.mul(-3.4)));
      const shines = exp(d.mul(d).mul(-46)).mul(2.6).add(exp(d.mul(-7)).mul(0.7)).add(ray.mul(0.7));
      e.addAssign(mix(vec3(0.42, 0.72, 1).mul(shines).mul(mix(float(0.55), float(1), night)), vec3(1, 0.72, 0.3).mul(shines).mul(2.4), lit));
    });
    e.mulAssign(glow.mul(breath));
    // The heart of the Hearth's fire: a crust forms on its coals and breaks, and its brands are burned through, with live cracks that breathe, hottest low down.
    if (lamps) {
      const off = rest.sub(vec3(HUB_FIRE.x, HEARTH_FOOT, HUB_FIRE.z)).toVar();
      If(off.xz.length().lessThan(0.95).and(off.y.greaterThan(0)).and(off.y.lessThan(1.05)), () => {
        const broad = texture(cloths.cloth, vec2(off.x.add(off.y.mul(0.71)), off.z.add(off.y.mul(0.83))).div(0.86)).level(1), fine = texture(cloths.cloth, vec2(off.x.sub(off.y.mul(0.6)), off.z.add(off.y)).div(0.29)).level(1.5), small = texture(cloths.cloth, vec2(off.x.add(off.y.mul(0.5)), off.z.sub(off.y.mul(0.9))).div(0.21)).level(2);
        const skin = broad.a.mul(0.6).add(fine.r.mul(0.4)).toVar(), breathes = sin(time.mul(1.6).add(broad.r.mul(17))).mul(0.5).add(0.5).toVar(), coal = clamp(glow.mul(8), 0, 1);
        const dark = smoothstep(0.16, 0.05, dot(own, vec3(0.3, 0.6, 0.1))), crack = smoothstep(0.045, 0.004, abs(skin.sub(0.5))).add(smoothstep(0.62, 0.72, skin).mul(0.35));
        e.mulAssign(mix(float(1), mix(float(1.15), float(0.07), smoothstep(0.42, 0.56, broad.a.mul(0.3).add(small.a.mul(0.7)).sub(breathes.mul(0.07)))), coal));
        e.addAssign(vec3(3.4, 0.72, 0.07).mul(crack).mul(smoothstep(0.95, 0.2, off.y)).mul(breathes.mul(0.8).add(0.4)).mul(dark).mul(coal.oneMinus()).mul(hearthGlow));
      });
    }
    // Light through a leaf or a cloth with the sun behind it.
    const thin = clamp(fx.z.mul(6), 0, 1).mul(float(1).sub(clamp(glow.mul(8), 0, 1)));
    const back = max(dot(normalize(rest.sub(cameraPosition)), keyDir), 0);
    e.addAssign(own.mul(keyColour).mul(thin).mul(back.mul(back).mul(0.13).add(0.03)));
    if (lamps) If(wet.greaterThan(0.01), () => { e.addAssign(lampsInWet(rest, cameraWorldMatrix.mul(vec4(wetted.xyz, 0)).xyz, wetted.w, paint.a).mul(min(wet.mul(1.6), 1)).mul(smoothstep(0.55, 0.9, up)).mul(wetted.w.mul(0.75).add(0.25))); });
    if (lamps) {
      const lamp = varying(attribute('lamp', 'vec2'), 'vLamp');
      e.addAssign(surface.mul(lampLight(lamp, burns)));
    }
    return e;
  })();

  const material = new MeshStandardNodeMaterial({ side, vertexColors: false });
  material.positionNode = positionLocal.add(local);
  material.colorNode = vec4(surface, 1);
  material.emissiveNode = glowing;
  material.normalNode = wetted.xyz;
  /** How much of a point is bronze that sleeps in old stone. */
  const bronze = lamps ? float(0) : smoothstep(0.05, 0.3, fx.y).mul(float(1).sub(clamp(abs(fx.w.sub(0.5)).mul(8), 0, 1))).mul(float(1).sub(lit));
  material.roughnessNode = mix(mix(look.element(2).x, float(0.42), bronze), mix(float(0.3), float(0.07), wetted.w).max(veiled), wet.mul(0.85));
  material.metalnessNode = max(select(layer.equal(IRON), float(0.35), float(0)), bronze.mul(0.5));
  material.aoNode = mix(float(0.7), float(1), paint.a);
  const shade = cloudShadeNode(rest, sunDir);
  material.receivedShadowNode = Fn(([shadow]: [Vec3]) => shadow.mul(shade)) as unknown as () => Node; // called with the shadow
  // Old stone a player has woken is held together by gold (mendedGold.ts: `userData.mended`).
  if (!lamps) wearGold(material, { at, up: height, where: stone.mul(select(layer.equal(IRON), float(0), float(1))).mul(float(1).sub(smoothstep(0.5, 0.8, up).mul(min(mossAmount.add(snow), 1)).mul(0.7))), size: 2.8, much: 0.5 });
  material.name = 'place';
  return open ? opens(material) : material;
}

/** How far a surface faces up, in the world. */
function modelNormalMatrixUp() {
  return normalize(modelWorldMatrix.mul(vec4(normalLocal, 0)).xyz).y;
}
