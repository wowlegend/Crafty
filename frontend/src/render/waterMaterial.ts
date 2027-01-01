import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, dFdx, dFdy, Loop, Break, uniform, varying, texture, mrt, vec2, vec3, vec4, float, int, mix, clamp, min, max, abs, exp, sqrt, pow, dot, floor, fract, log2, exp2,
  smoothstep, sin, normalize, reflect, luminance, step as stepNode, length, positionGeometry, positionWorld, positionView, cameraPosition, cameraViewMatrix,
  cameraWorldMatrix, cameraProjectionMatrix, cameraProjectionMatrixInverse, cameraNear, cameraFar, perspectiveDepthToViewZ, getViewPosition,
  getScreenPosition, screenUV, screenCoordinate, interleavedGradientNoise, packNormalToRGB,
} from 'three/tsl';
import * as THREE from 'three';
import { colourBehind, depthBehind } from './behindNodes.ts';
import { cellHash } from './cellHash.ts';
import {
  water, waterShape, waterKind, toWind, fromWind, swell, swellHeight, wash, washPhase, caustics, skyAlong, rainRings, onScreen, gradable,
} from './waterNodes.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { windAt, windTime } from './windNode.ts';
import { aurora, auroraNow } from './aurora.ts';
import { starfall } from './starfall.ts';
import { rangeInWater } from './rangeInWater.ts';
import { WAKE_SIZE, WAKE_STEP, type createWakes } from './waterWakes.ts';
import type { Tier } from './tierGovernor.ts';
import type { Float, Vec2, Vec3, Vec4 } from '../types/nodes.ts';

// The water's surface, seen from above. The world is already on screen when it draws, so it reads that picture back:
// bent by the ripples for the bed under it, and marched for what stands over it. Everything it draws goes through one
// colour, with fog after.

const lin = (hex: string) => vec3(...new THREE.Color(hex).toArray());
/** One for each kind of water: lake, sea, snow country, swamp. */
type ByKind = readonly [lake: Vec3, open: Vec3, ice: Vec3, bog: Vec3];
const lerpKind = (sea: Float, cold: Float, swamp: Float, [lake, open, ice, bog]: ByKind) => mix(mix(mix(lake, open, sea), ice, cold), bog, swamp);

/** Light lost to a metre of water, by colour (red goes first, so sand turns aqua, then blue). Lake, sea, snow country, swamp. */
const LOSS: ByKind = [vec3(0.62, 0.2, 0.2), vec3(0.4, 0.065, 0.055), vec3(0.4, 0.11, 0.06), vec3(0.75, 0.42, 0.95)];
/** The water's own colour where it is thin, and where it is deep. */
const THIN: ByKind = [lin('#58C2B4'), lin('#48DEDC'), lin('#98E2EA'), lin('#98A452')];
const DEEP: ByKind = [lin('#2C7C86'), lin('#1583AC'), lin('#3C86AE'), lin('#46592F')];
const FOAM = lin('#F4FAFA');
const SAND = lin('#D9C08C'), GROWN = lin('#3F5F58'); // a bed nobody can see: bare, and under coral or weed

const depthAt = (uv: Vec2) => perspectiveDepthToViewZ(depthBehind(uv).r, cameraNear, cameraFar).negate();

/** -1 where nothing but the sky is in the picture, 1 where something stands. */
const skyward = (uv: Vec2) => stepNode(0.99999, depthBehind(onScreen(uv)).r).mul(-2).add(1);

/** What a ray from `from` along `dir` (view space) meets on screen: vec4(colour, how sure), and that under nought where it is only the sky. `steps` 0 looks only
 *  at what stands far off. */
export const mirrored = (steps: number) => Fn(([from, dir, reach]: [Vec3, Vec3, Float]) => {
  const hit = vec4(0).toVar();
  if (steps > 0) {
    const jitter = fract(interleavedGradientNoise(screenCoordinate.xy).add(water.dither));
    const last = float(0).toVar();
    Loop({ start: int(0), end: int(steps), type: 'int', condition: '<' }, ({ i }) => {
      const k = float(i).add(jitter).add(0.35).div(steps).toVar();
      const t = k.mul(k).mul(reach).toVar();
      const p = from.add(dir.mul(t)).toVar();
      const at = getScreenPosition(p, cameraProjectionMatrix).toVar();
      If(at.x.lessThan(0).or(at.x.greaterThan(1)).or(at.y.lessThan(0)).or(at.y.greaterThan(1)).or(p.z.greaterThan(-0.1)), () => { Break(); });
      const behind = p.z.negate().sub(depthAt(at)).toVar();
      If(behind.greaterThan(0).and(behind.lessThan(t.sub(last).mul(1.6).add(0.6))), () => {
        // Halve the last stride twice, so an edge is not a stair.
        const a = last.toVar(), b = t.toVar();
        for (let n = 0; n < 3; n++) {
          const m = a.add(b).mul(0.5).toVar();
          const q = from.add(dir.mul(m)).toVar();
          const over = q.z.negate().sub(depthAt(getScreenPosition(q, cameraProjectionMatrix))).greaterThan(0);
          If(over, () => { b.assign(m); }).Else(() => { a.assign(m); });
        }
        const uv = getScreenPosition(from.add(dir.mul(b)), cameraProjectionMatrix).toVar();
        const edge = smoothstep(0, 0.12, uv.x).mul(smoothstep(0, 0.12, float(1).sub(uv.x))).mul(smoothstep(0, 0.08, uv.y));
        hit.assign(vec4(colourBehind(uv).rgb, edge));
        Break();
      });
      last.assign(t);
    });
  }
  If(hit.a.lessThan(0.01), () => {
    // Nothing in the way as far as was looked: what stands beyond it, where the picture holds it. The sky, clouds and all, and before it the far ranges and the great
    // mountain, which stand further off than any step reaches: asked for sky alone, a still lake had none of them in it.
    const uv = getScreenPosition(from.add(dir.mul(2600)), cameraProjectionMatrix).toVar();
    const inside = smoothstep(0, 0.15, uv.x).mul(smoothstep(0, 0.15, float(1).sub(uv.x))).mul(smoothstep(0, 0.12, uv.y)).mul(smoothstep(0, 0.02, float(1).sub(uv.y)));
    const open = smoothstep(0.75, 0.95, depthAt(onScreen(uv)).div(from.z.negate().add(max(dir.z.negate(), 0.03).mul(reach))));
    hit.assign(vec4(colourBehind(onScreen(uv)).rgb, inside.mul(open).mul(stepNode(dir.z, -0.02)).mul(skyward(uv))));
  });
  return hit;
});

/** The same in two looks, for a phone: what lies far off along the ray stands in the picture very nearly where the ray's own end does, so the mountains, the far shore and the
 *  clouds are found at once; and what is not so far by asking again at the distance of what was found. Nothing nearer than twice as far as the water itself. */
export const glimpsed = Fn(([from, dir]: [Vec3, Vec3]) => {
  const ahead = max(dir.z.negate(), 0.03).toVar(), here = from.z.negate().toVar(), seen = (t: Float) => getScreenPosition(from.add(dir.mul(t)), cameraProjectionMatrix);
  const away = clamp(depthAt(onScreen(seen(float(2600)))).sub(here).div(ahead), 12, 2600).toVar(), uv = seen(away).toVar(), found = depthAt(onScreen(uv)).toVar();
  const inside = smoothstep(0, 0.1, uv.x).mul(smoothstep(0, 0.1, float(1).sub(uv.x))).mul(smoothstep(0, 0.07, uv.y)).mul(smoothstep(0, 0.02, float(1).sub(uv.y)));
  // What was found stands about where the ray is by then: no reed before the eye, and no trunk far behind.
  const there = smoothstep(1.4, 2.2, found.div(here)).mul(smoothstep(0.35, 0.6, found.div(here.add(ahead.mul(away)))));
  return vec4(colourBehind(onScreen(uv)).rgb, inside.mul(there).mul(stepNode(dir.z, -0.05)).mul(skyward(uv)));
});

/** What the ambient pass reads of the sheet: a flat face `up` (1) or down (-1), and no albedo, so it adds no bounce to a mirror. */
export const sheetTargets = (up: number) => mrt({
  diffuseColor: vec4(0, 0, 0, 1),
  normal: vec4(packNormalToRGB(normalize(cameraViewMatrix.mul(vec4(0, up, 0, 0)).xyz)), 1),
});

/** Broken plates of ice in the cells `at` counts in, straight edged with their corners off: how far inside its plate a point is (under 0 between two), the
 *  plate's own number, and which way its middle lies. */
const plates = Fn(([at]: [Vec2]) => {
  const cell = floor(at).toVar(), here = at.sub(cell).toVar(), first = float(9).toVar(), next = float(9).toVar(), own = float(0).toVar(), way = vec2(0).toVar(), other = vec2(9).toVar();
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const n = cellHash(cell.add(vec2(i, j))).toVar(), to = vec2(i, j).add(vec2(n, fract(n.mul(57.31))).mul(0.62).add(0.19)).sub(here).toVar(), d = dot(to, to).toVar();
    If(d.lessThan(first), () => { next.assign(first); other.assign(way); first.assign(d); own.assign(fract(n.mul(311.7))); way.assign(to); })
      .ElseIf(d.lessThan(next), () => { next.assign(d); other.assign(to); });
  }
  // From the line midway between two middles, not from the middle: a plate is a broken pane and no pebble.
  const edge = next.sub(first).div(max(length(other.sub(way)), 0.05)).mul(0.5);
  return vec4(min(edge, float(0.66).sub(max(way.x.abs().add(way.y.abs()).mul(0.72), max(way.x.abs(), way.y.abs())))), own, way);
});

/** The sheet's position and what its fragments need of the undisplaced point, shared by both faces. */
export function waterVertex() {
  const centre = uniform(new THREE.Vector2());
  const flat = positionGeometry.xz.add(centre);
  const position = Fn(() => {
    const shape = waterShape(flat).toVar();
    const kind = waterKind(flat);
    const near = float(1).sub(smoothstep(160, 420, length(positionGeometry.xz)));
    const s = swell(flat, swellHeight(flat, shape.x, kind.x).mul(near));
    // On the shore only the lift counts: a sheet that also slid sideways would tear off the sand.
    return vec3(positionGeometry.x.add(s.disp.x), s.disp.y.add(wash(flat, shape.y, kind.x).mul(near).mul(water.still.oneMinus())), positionGeometry.z.add(s.disp.z));
  })();
  return { centre, position, xz: varying(flat, 'vSheet') };
}

/** Metres over the water past which a ray looks for nothing: higher than a great tree, a cliff by the sea or the giant stands. */
const HIGHEST = 75;

/** The surface's material at a tier: the lower, the fewer steps the reflection's march takes; at the lowest it is two looks at what stands far off. */
export function createWaterMaterial({ wakes, tier = 'high', mirror = false }: { wakes: ReturnType<typeof createWakes>; tier?: Tier; mirror?: boolean }) {
  // In the mirror land (world/law.ts) it is all there is to see: no ripple, foam, ice or web of light, and what stands on it is looked for more finely, at the lowest tier too.
  const steps = mirror ? { high: 28, med: 14, low: 9 }[tier] : { high: 12, med: 7, low: 0 }[tier], stirred = mirror ? 0 : 1;
  const plain = tier === 'low';
  const { centre, position, xz } = waterVertex();

  const shade = Fn(() => {
    const p = xz;
    const across = { x: dFdx(p).toVar(), y: dFdy(p).toVar() }; // how far apart two points of the picture lie on it: what is read for some of them only asks it
    const toEye = cameraPosition.sub(positionWorld).toVar();
    const dist = length(toEye).toVar();
    const V = toEye.div(dist).toVar();
    const shape = waterShape(p).toVar();
    // Under dry land there is no water: what a cave would show is the sheet through its wall.
    shape.x.lessThan(-1.6).discard();
    const kind = waterKind(p).toVar();
    const sea = kind.x, storm = water.storm;
    const flow = shape.zw, river = smoothstep(0.08, 0.5, length(shape.zw)).toVar();
    const t = windTime;

    // THE SURFACE. Two wind-driven layers and one the current carries; a gust darkens and roughens the patch it crosses.
    const wp = toWind(p).toVar();
    const wind = windAt(p).z.toVar();
    // A lake lies like glass between the breaths of the wind, and what stands behind it stands in it: broad still sheets, and the ruffled patches that cross them.
    const breath = texture(water.ripples, wp.div(vec2(118, 71)).sub(vec2(t.mul(0.011), t.mul(0.004)))).a.mul(0.75).add(texture(water.ripples, wp.div(vec2(37, 19)).sub(vec2(t.mul(0.02), 0))).a.mul(0.25));
    const glass = mirror ? float(0) : smoothstep(0.6, 0.44, breath.add(wind.mul(0.12))).mul(sea.oneMinus()).mul(river.oneMinus()).mul(float(1).sub(storm)).mul(float(1).sub(water.rain)).toVar();
    const rough = mix(mix(float(0.3), float(0.62), sea), float(0.45), river).mul(wind.mul(0.75).add(0.7)).mul(storm.mul(0.9).add(1)).mul(mirror ? 0.035 : glass.mul(0.86).oneMinus()).toVar();
    const slopeOf = (texel: Vec4) => texel.rg.sub(0.5).mul(2);
    const a = texture(water.ripples, wp.div(vec2(13, 17)).sub(vec2(t.mul(0.05), 0)));
    const turned = vec2(wp.x.mul(0.92).add(wp.y.mul(0.39)), wp.y.mul(0.92).sub(wp.x.mul(0.39)));
    const b = texture(water.ripples, turned.div(5.1).sub(vec2(t.mul(0.085), t.mul(0.012))));
    const carried = p.div(6.5).sub(vec2(0.8, 0.6).mul(t.mul(0.05)).mul(float(1).sub(river)));
    const c0 = fract(t.mul(0.42)), c1 = fract(t.mul(0.42).add(0.5));
    const f0 = texture(water.ripples, carried.sub(flow.mul(c0.mul(0.37))));
    const f1 = plain ? f0 : texture(water.ripples, carried.sub(flow.mul(c1.mul(0.37))).add(0.37));
    const half = plain ? float(0) : abs(c0.mul(2).sub(1));
    const run = mix(f0, f1, half).toVar();
    const windSlope = slopeOf(a).mul(0.42).add(slopeOf(b).mul(0.26)).toVar();
    const slope = fromWind(windSlope).mul(mix(1, 0.45, river)).add(slopeOf(run).mul(mix(0.16, 0.42, river))).mul(rough).toVar();
    const near = float(1).sub(smoothstep(160, 420, dist));
    const sw = swell(p, swellHeight(p, shape.x, sea).mul(near));
    slope.addAssign(sw.slope);
    const wakeUv = p.sub(wakes.origin).div(WAKE_SIZE * WAKE_STEP);
    const inPatch = stepNode(max(abs(wakeUv.x.sub(0.5)), abs(wakeUv.y.sub(0.5))), 0.49).mul(wakes.on);
    const wakeFoam = float(0).toVar(), ringed = float(0).toVar();
    // Read only inside the patch, and only while something has stirred it.
    If(inPatch.greaterThan(0), () => {
      wakeFoam.assign(wakes.texture.sample(wakeUv).level(0).b.mul(inPatch));
      if (plain) return;
      const px = 1 / WAKE_SIZE;
      const dx = wakes.texture.sample(wakeUv.add(vec2(px, 0))).level(0).r.sub(wakes.texture.sample(wakeUv.sub(vec2(px, 0))).level(0).r);
      const dz = wakes.texture.sample(wakeUv.add(vec2(0, px))).level(0).r.sub(wakes.texture.sample(wakeUv.sub(vec2(0, px))).level(0).r);
      slope.addAssign(vec2(dx, dz).mul(2.2).mul(inPatch));
      ringed.assign(smoothstep(0.004, 0.09, length(vec2(dx, dz))).mul(inPatch));
    });
    if (!plain) If(water.rain.greaterThan(0.01).and(dist.lessThan(34)), () => { slope.addAssign(rainRings(p).mul(water.rain).mul(float(1).sub(smoothstep(10, 34, dist))).mul(0.55)); });

    // THE BED. Bent by the ripples, never by something standing nearer than the water.
    const surfZ = positionView.z.negate().toVar();
    const d0 = depthBehind(screenUV).r.toVar();
    const z0 = perspectiveDepthToViewZ(d0, cameraNear, cameraFar).negate().toVar();
    const nv = cameraViewMatrix.mul(vec4(slope.x.negate(), 0, slope.y.negate(), 0)).xy;
    const bend = nv.mul(vec2(1, -1)).mul(min(z0.sub(surfZ), 2.2)).mul(0.5).div(max(surfZ, 1)).toVar();
    const uvB = onScreen(screenUV.add(bend)).toVar();
    const dB = depthBehind(uvB).r.toVar();
    const zB = perspectiveDepthToViewZ(dB, cameraNear, cameraFar).negate();
    If(zB.lessThan(surfZ), () => { uvB.assign(screenUV); dB.assign(d0); });
    const bed = cameraWorldMatrix.mul(vec4(getViewPosition(uvB, dB, cameraProjectionMatrixInverse), 1)).xyz.toVar();
    const bed0 = cameraWorldMatrix.mul(vec4(getViewPosition(screenUV, d0, cameraProjectionMatrixInverse), 1)).xyz;
    const touch = max(positionWorld.y.sub(bed0.y), 0).toVar(); // metres of water straight under this very pixel's bed
    const seen = max(positionWorld.y.sub(bed.y), 0).toVar();
    // Past the loaded ground nothing lies under this sheet yet: there the map says how deep it is, and the bed is painted.
    const deepBed = max(seen, shape.x.mul(0.95));
    const far = smoothstep(water.loaded.sub(14), water.loaded, dist).toVar();
    const sunk = float(SEA_LEVEL).sub(bed.y).toVar();
    const standIn = far.max(smoothstep(2, 4, sunk.sub(max(shape.x, 0)))).toVar();
    const depth = mix(mix(seen, deepBed, smoothstep(1.4, 1.9, sunk)), max(shape.x, 0.15), standIn).toVar();

    const cosT = sqrt(float(1).sub(float(1).sub(V.y.mul(V.y)).mul(0.565)));
    const loss = lerpKind(kind.x, kind.y, kind.z, LOSS);
    // A river is cut deepest down its middle: from above its banks are pale and its channel dark.
    const channel = river.mul(smoothstep(1, 9, shape.y)).toVar();
    const path = depth.div(cosT).add(depth.mul(0.45)).add(channel.mul(3.2));
    const through = exp(loss.mul(path).negate()).toVar();
    const light = water.sunLight.mul(0.8).add(water.skyLight).toVar();
    // Under deep water no bed is made out, so none is worked out.
    const under = vec3(0).toVar();
    If(max(through.x, through.y, through.z).greaterThan(0.004), () => {
      const web = caustics(bed, across).mul(mirror ? 0.1 : 1).mul(float(1).sub(smoothstep(0.5, 7, seen))).mul(smoothstep(0.02, 0.35, seen)).mul(float(1).sub(far));
      const sunShare = water.sunLight.div(max(water.sunLight.add(water.skyLight), vec3(0.001)));
      // The map's texel is wider than a coral head: a still web frays the reef's edge.
      const frayed = smoothstep(0.3, 0.72, plain ? kind.w.mul(0.9) : kind.w.mul(0.9).add(texture(water.webs, bed.xz.div(53)).grad(across.x.div(53), across.y.div(53)).a.sub(0.5).mul(0.7)));
      const sand = mix(SAND, GROWN, frayed.mul(0.85)).mul(water.sunLight.add(water.skyLight)).mul(run.a.mul(0.3).add(0.85));
      const real = colourBehind(uvB).rgb.mul(sunShare.mul(web.mul(1.5).sub(0.12)).add(1));
      const ground = mix(real, sand, standIn).toVar();
      if (mirror) ground.assign(mix(ground, vec3(luminance(ground)).mul(vec3(1.3, 1.26, 1.24)), 0.8)); // salt
      // A metre or two of water takes the yellow out of the sand, which would turn the shallows green.
      under.assign(mix(ground, vec3(luminance(ground)).mul(vec3(0.92, 1.03, 1.05)), smoothstep(0, 1.3, depth).mul(0.78))
        .mul(mix(vec3(1), vec3(0.8, 1.05, 1.08), smoothstep(0.05, 0.9, depth))));
    });
    const thin = lerpKind(kind.x, kind.y, kind.z, THIN), deep = lerpKind(kind.x, kind.y, kind.z, DEEP);
    const own = mix(mix(thin, deep, max(smoothstep(0.5, 13, depth), channel.mul(a.a.sub(0.5).mul(0.35).add(0.78)))), vec3(0.012, 0.03, 0.075), water.night.mul(0.84)).mul(a.a.mul(0.24).add(0.88)).mul(light).toVar();
    const body = under.mul(through).add(own.mul(float(1).sub(through))).toVar();
    // Under a storm the sea is slate, the shallows with it: the bright sand it takes its blue from has no sun on it.
    body.assign(mix(body, vec3(luminance(body)).mul(vec3(0.7, 0.98, 1.12)), storm.mul(0.62)).mul(storm.mul(-0.4).add(1)));
    // Sun through the back of a swell.
    const facing = max(dot(V.xz.negate(), water.keyDir.xz), 0);
    body.addAssign(thin.mul(water.sunLight).mul(smoothstep(0.1, 1, sw.lift.add(run.b.sub(0.5)))).mul(facing.mul(0.8).add(0.12)).mul(sea).mul(smoothstep(1.5, 5, depth)).mul(0.5));

    // THE MIRROR.
    const calmN = normalize(vec3(slope.x.mul(-0.55), 1, slope.y.mul(-0.55))).toVar();
    const nv0 = max(dot(calmN, V), 0.0);
    const fresnel = float(0.02).add(pow(float(1).sub(nv0), 4).mul(0.98)).mul(mix(0.9, 0.72, smoothstep(0.4, 1.2, rough))).pow(mix(float(1), float(0.6), glass)).toVar(); // and where it is still one sees more of what stands over it than of its bed
    if (mirror) fresnel.assign(fresnel.mul(0.4).add(0.6)); // over white salt the sky is brighter than what lies under it
    const R = reflect(V.negate(), calmN).toVar();
    R.assign(normalize(vec3(R.x, max(R.y, 0.012), R.z)));
    // In a blue grotto (missions/secrets/GrottoView.tsx) there is no sky to mirror, and the water shines from below.
    const den = smoothstep(water.den.z, water.den.z.sub(0.9), length(p.sub(water.den.xy))).toVar(), open = den.oneMinus();
    const sky = mix(skyAlong(R), vec3(0.004, 0.045, 0.07), den).toVar();
    body.addAssign(vec3(0.004, 0.42, 0.66).mul(den.mul(water.den.w)).mul(smoothstep(0.1, 3.2, depth)).mul(a.a.mul(0.5).add(b.b.mul(0.6)).add(0.35)));
    sky.addAssign(((mirror ? aurora.node(R).mul(auroraNow) : aurora.inWater(R)) as Vec3).add(starfall(R, float(0), 2.6)).mul(open));
    const along = cameraViewMatrix.mul(vec4(R, 0)).xyz, got = (plain && !mirror ? glimpsed(positionView, along) : mirrored(steps)(positionView, along, min(clamp(dist.mul(3), mirror ? 300 : 24, 900), float(HIGHEST).div(R.y)))).toVar();
    sky.assign(mix(sky, got.rgb, got.a.abs()));
    // The great range is painted on the sky after this picture of it was taken, so it is laid in the water from its own picture; and there the broken mountain stands whole.
    const peaks = rangeInWater(R).toVar();
    sky.assign(mix(sky, peaks.rgb, peaks.a.mul(max(got.a, 0).oneMinus()).mul(open)));
    const lit = mix(body, sky, fresnel).toVar();

    // THE SUN ON IT, OR THE MOON. Sharp flecks whose size on screen holds at any distance, thick along the light's path.
    const octave = log2(max(dist, 3)).toVar();
    const o0 = floor(octave), of = fract(octave);
    const fleck = (o: Float, shift: number) => {
      const s = exp2(o).mul(0.075);
      const g0 = texture(water.ripples, wp.div(vec2(s, s.mul(1.7))).sub(vec2(t.mul(0.35), shift)).add(shift)).level(1.5);
      return slopeOf(g0);
    };
    const flecks = plain ? slopeOf(b) : mix(fleck(o0, 0.13), fleck(o0.add(1), 0.61), of);
    // A low sun or moon is caught by every steeper ripple between it and the eye, so its path runs in to your feet.
    const low = float(1).sub(smoothstep(0.06, 0.42, water.keyDir.y)).toVar();
    const churn = fromWind(flecks.mul(rough.mul(0.5).add(mirror ? 0.01 : 0.14)).mul(low.mul(0.5).add(1)));
    const glintN = normalize(vec3(slope.x.add(churn.x).negate(), 1, slope.y.add(churn.y).negate()));
    const H = normalize(V.add(water.keyDir));
    const spark = (mirror ? smoothstep(0.9982, 0.99985, dot(glintN, H)).mul(0.5) : smoothstep(mix(0.9965, 0.984, low), mix(0.9992, 0.994, low), dot(glintN, H))).toVar(); // on a mirror a narrow way of light, and no wall of it
    const sheen = pow(max(dot(normalize(vec3(slope.x.mul(-0.8), 1, slope.y.mul(-0.8))), H), 0), mirror ? float(420) : mix(220, 70, low));
    const sunUp = smoothstep(-0.02, 0.08, water.keyDir.y);
    lit.addAssign(water.keyColor.mul(spark.mul(low.mul(1.1).add(1.5)).add(sheen.mul(low.mul(0.25).add(0.35)))).mul(sunUp).mul(open).mul(smoothstep(0.02, 0.4, depth)));

    // FOAM. One lace at two sizes; each kind of foam only says how much of it shows.
    const drift = fromWind(vec2(t.mul(0.05), 0));
    const laceUv = p.sub(drift).add(slope.mul(0.35)).toVar();
    const shore = shape.y, speed = length(flow).toVar();
    const broad = plain ? 3.6 : 8.7; // where it is the only one it is the fine one: the broad web alone is a net of white ropes
    const w1 = vec4(0.5).toVar(), w0 = vec4(0.5).toVar();
    // Out on calm deep water nothing foams, and nothing is read.
    If(shore.lessThan(32).or(touch.lessThan(1.5)).or(storm.greaterThan(0.2)).or(speed.greaterThan(0.3)).or(max(wakeFoam, ringed).greaterThan(0)).or(max(kind.y.sub(0.4), kind.z).greaterThan(0.01)), () => {
      w1.assign(texture(water.webs, laceUv.div(broad).add(0.31)).grad(across.x.div(broad), across.y.div(broad)));
      // The broad web pushes the fine one about, or its cells sit like cobbles.
      w0.assign(plain ? w1 : texture(water.webs, laceUv.add(w1.ag.sub(0.5).mul(0.9)).div(2.6)).grad(across.x.div(2.6), across.y.div(2.6)));
    });
    const lace = w0.g.mul(0.55).add(w1.g.mul(0.3)).add(w0.b.mul(0.15)).toVar();
    // Lines that roll in along the shore's own shape: sharp at the front, torn to lace behind.
    const phase = washPhase(p, shore).add(w1.a.mul(0.1)).toVar();
    const behind = fract(phase);
    const reach = mix(float(2.4), float(20), sea).mul(storm.mul(0.5).add(1)).toVar();
    const inShore = smoothstep(-1.5, 0.3, shore).mul(float(1).sub(smoothstep(reach.mul(0.35), reach, shore))).mul(stirred);
    const torn = smoothstep(0.3, 0.62, run.a.mul(0.5).add(w1.a.mul(0.5)));
    const roll = float(1).sub(smoothstep(0, 0.42, behind)).mul(smoothstep(0, 0.035, behind)).mul(inShore).mul(mix(0.55, 1, torn));
    // The rim where water touches sand, rock or a leg.
    const rimW = mix(float(0.07), float(0.16), sea).mul(storm.add(1)).mul(w1.a.mul(0.9).add(0.55));
    const rim = float(1).sub(smoothstep(0, rimW, touch)).mul(float(1).sub(smoothstep(60, 140, dist))).mul(stirred).toVar();
    const old = float(1).sub(smoothstep(0, rimW.mul(4), touch)).mul(0.36).mul(float(1).sub(smoothstep(40, 90, dist))).mul(stirred);
    // White horses in a blow, streaks and boils where a river hurries.
    const caps = smoothstep(0.5, 1.25, sw.lift.add(b.b.sub(0.5).mul(1.1)).add(w1.a.sub(0.5).mul(0.9)).add(wind.mul(0.3))).mul(sea).mul(smoothstep(0.25, 1, storm)).mul(0.85);
    const streaks = smoothstep(0.5, 0.8, run.b).mul(smoothstep(0.5, 1.7, speed)).mul(0.5)
      .add(smoothstep(0.9, 2.2, speed).mul(float(1).sub(smoothstep(0.3, 3.2, shore))).mul(0.55));
    const still = smoothstep(0, 0.6, kind.z).mul(0.94).oneMinus().toVar(); // no wave ever breaks in a swamp
    const want = max(max(max(roll.mul(0.92), old), rim).mul(still), max(caps, max(streaks, wakeFoam))).toVar();
    const laced = smoothstep(float(1).sub(want), float(1.34).sub(want.mul(0.86)), lace);
    const foam = clamp(max(laced.mul(smoothstep(0, 0.12, want)), smoothstep(0.8, 0.97, rim).mul(still)), 0, 1).mul(mix(0.92, 0.55, smoothstep(120, 420, dist))).mul(open).toVar();
    const white = water.sunLight.add(water.skyLight).toVar();
    // Foam is the brightest thing on the shore and nearly white at any hour but night.
    const foamLit = FOAM.mul(mix(white, vec3(luminance(white)), 0.55)).mul(1.25).mul(lace.mul(0.25).add(0.82));
    // Duckweed lies on a swamp's water in rafts, broken where anything stirs it.
    If(kind.z.greaterThan(0.05), () => {
      const raft = texture(water.webs, p.div(37).add(0.17)), leafy = raft.a.mul(0.75).add(w1.a.mul(0.35)).add(lace.mul(0.12)).sub(smoothstep(0.3, 1.6, speed).add(wakeFoam).mul(0.5));
      // Near by it is a crowd of round leaves, each its own green, with water black between them.
      // Two lays of them, turned on each other and every leaf out of its place: one alone was a grid of dots to whoever stood in it.
      const near = float(1).sub(smoothstep(5, 14, dist)).toVar(), leaf = float(0).toVar(), own = float(0.5).toVar();
      If(near.greaterThan(0), () => {
        for (const cell of [p.mul(26), vec2(p.x.mul(0.8).sub(p.y.mul(0.6)), p.x.mul(0.6).add(p.y.mul(0.8))).mul(19)]) {
          const at = cell.toVar(), a = cellHash(at).toVar(), off = vec2(a, cellHash(at.add(31))).sub(0.5).mul(0.42), wide = a.mul(7.3).fract().mul(0.14).add(0.3);
          const one = float(1).sub(smoothstep(wide.mul(0.72), wide, length(fract(at).sub(0.5).sub(off)))).toVar();
          If(one.greaterThan(leaf), () => { leaf.assign(one); own.assign(a); });
        }
      });
      const weed = smoothstep(0.6, 0.7, leafy.add(own.sub(0.5).mul(0.12).mul(near))).mul(kind.z).mul(stirred).mul(smoothstep(5, 2.6, depth)).mul(mix(0.94, leaf.mul(0.5).add(0.5), near));
      lit.assign(mix(lit, mix(lin('#5F8420'), lin('#B2CC48'), mix(lace, own, near.mul(0.7))).mul(white).mul(0.62), weed));
    });
    // Cold water is freezing over: broken plates of ice with snow on them, close along the shore and scattered out on the open water, each with a ledge under
    // the water that shines green about it. They part round whoever wades.
    const cold = smoothstep(0.45, 0.9, kind.y).mul(stirred).toVar();
    If(cold.greaterThan(0.02), () => {
      const on = p.sub(drift.mul(0.6)).toVar(), far = smoothstep(60, 190, dist).toVar();
      const close = cold.mul(smoothstep(26, 2, shore).mul(0.5).sub(0.32)).sub(smoothstep(0.2, 1.1, speed).add(wakeFoam.mul(1.6)).add(ringed.mul(0.35)).add(storm.mul(0.25))).toVar();
      const ice = float(0).toVar(), ledge = float(0).toVar(), tone = float(0.8).toVar();
      const lay = (across: number, less: number) => {
        // Whether a plate is there is asked at its middle, so each is there whole or not at all.
        const it = plates(on.add(b.ag.sub(0.5).mul(0.2)).div(across)).toVar(), raft = texture(water.webs, on.add(it.zw.mul(across)).div(61).add(0.43)).level(1).a;
        const share = close.sub(less).add(cold.mul(raft).mul(1.5)), px = dist.div(across * 700), lies = smoothstep(-0.02, 0.02, share.sub(it.y));
        const inside = smoothstep(float(0.03).sub(px), px.add(0.036), it.x).mul(lies).mul(ice.oneMinus()).toVar(), metres = it.x.sub(0.03).mul(across).toVar();
        ledge.assign(max(ledge, smoothstep(-0.42, -0.04, metres).mul(lies)));
        // Bare ice at the broken edge, its lip bright on the side of the light, and blown snow over the rest, thin in the middle of some.
        const lean = dot(normalize(it.zw.add(1e-4)), water.keyDir.xz).negate(), lip = smoothstep(0.16, 0.05, metres), bare = smoothstep(0.5, 0.12, metres.add(lace.sub(0.4).mul(0.5)));
        const snow = it.y.mul(0.1).add(0.86).add(lace.sub(0.4).mul(0.1)).sub(smoothstep(0.55, 0.8, b.b.mul(0.6).add(raft.mul(0.5))).mul(0.12));
        tone.assign(mix(tone, mix(snow, 0.7, bare).add(lip.mul(lean.mul(0.24).add(0.14))), inside)); ice.assign(max(ice, inside));
      };
      lay(4.3, 0);
      if (!plain) lay(1.3, 0.12);
      const all = clamp(close.add(cold.mul(texture(water.webs, on.div(61).add(0.43)).a).mul(1.5)), 0, 1);
      ice.assign(mix(ice, all.mul(0.72), far)); tone.assign(mix(tone, 0.8, far));
      lit.assign(mix(lit, lin('#4FC3C4').mul(white).mul(0.5), ledge.mul(ice.oneMinus()).mul(far.oneMinus()).mul(0.6)));
      lit.assign(mix(lit, mix(lin('#5FAFD2'), lin('#F8FBFF'), smoothstep(0.62, 0.92, tone)).mul(white).mul(tone.mul(1.08)), ice.mul(0.97)));
      foam.mulAssign(ice.oneMinus());
    });
    lit.assign(mix(lit, foamLit, foam));
    // By night what lives in it shines where it is stirred: round whoever wades, along the rings they send out, and where a wave turns over: a blue line along the
    // whole of a warm shore and round every rock, faint in cold water.
    If(water.night.mul(still).greaterThan(0.02), () => {
      const cell = p.mul(9), own = cellHash(cell), at = fract(cell).sub(vec2(own.mul(7), own.mul(13)).fract().mul(0.6).add(0.2));
      const speck = plain ? float(0) : smoothstep(0.86, 0.9, own).mul(float(1).sub(smoothstep(0.03, 0.16, length(at)))).mul(sin(t.mul(own.mul(5).add(2)).add(own.mul(400))).mul(0.5).add(0.5));
      const swash = float(1).sub(smoothstep(0.05, 0.95, behind)).mul(inShore); // and dies down in the water it leaves behind
      const alive = wakeFoam.mul(lace.mul(0.9).add(0.35)).add(ringed.mul(lace.mul(0.5).add(0.12))).add(speck.mul(max(wakeFoam, ringed)).mul(2.2)).add(roll.mul(lace.mul(0.75).add(0.25)).add(swash.mul(lace).mul(0.3)).mul(mix(1.15, 0.16, cold)))
        .toVar();
      lit.mulAssign(alive.mul(water.night).mul(still).clamp(0, 1).mul(0.65).oneMinus()); // blue, and not white with some blue on it
      lit.addAssign(mix(vec3(0, 0.16, 0.8), vec3(0.14, 0.95, 0.95), smoothstep(0.2, 1.2, alive)).mul(alive).mul(water.night).mul(still).mul(1.1));
    });

    // Nothing at all at the very edge, so the sheet never ends in a line. Far off the coarse land can lie lower than it
    // should: where the map says dry, that land shows.
    const edge = mix(smoothstep(0, 0.035, touch), smoothstep(-0.3, 0.5, shape.x), far);
    If(edge.lessThan(1), () => { lit.assign(mix(colourBehind(screenUV).rgb, lit, edge)); });

    // Out to sea it takes the air's colour as the land does, and is one with the sky where they meet.
    return vec4(gradable(mix(lit, water.skyHorizon, smoothstep(900, 2700, dist))), 1);
  });

  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: true });
  material.positionNode = position;
  material.colorNode = shade();
  material.mrtNode = sheetTargets(1);
  material.userData.centre = centre;
  material.name = `water (${tier})`;
  return material;
}
