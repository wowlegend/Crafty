// The Isleback: half whale and half ray, as long as the village is wide, with a piece of the broken land on its back, a wood on that, a
// pond, and somebody's house whose window is lit at night. Now and then it comes from behind the mountain and swims over the Hearth, its shadow
// first (render/islebackShade.ts), with one long call. Where it is follows from the world's clock alone (islebackWay.ts), so friends see it in one
// place, and its back can be stood on (islebackHere.ts, missions/secrets/carp.ts). Its body, its skin and what grows on it are sculpted beforehand
// (scripts/art/bake-isleback.py): one mesh, one draw.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node, type NodeBuilder } from 'three/webgpu';
import {
  Fn, If, abs, atan, attribute, cameraPosition, clamp, cos, dFdx, dFdy, dot, float, interleavedGradientNoise, length, max, mix, normalize, normalLocal, positionLocal, positionPrevious, positionWorld, pow, screenCoordinate, select, sign, sin, smoothstep, sqrt, texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';
import type { Point } from '../types/place.ts';
import type { Tier } from '../render/tierGovernor.ts';
import { looksBack } from '../render/windNode.ts';
import { cloudShadowNode } from '../render/cloudFieldNode.ts';
import { islebackAt, islebackDark, islebackHeads } from '../render/islebackShade.ts';
import { cloths } from './farLandMaps.ts';
import { packPhoto } from '../render/packPictures.ts';
import { skyFrameRef } from '../render/mood.ts';
import { SMALL } from '../render/small.ts';
import { askAgain } from '../utils/askAgain.ts';
import { GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';
import { callOver, readyCall } from './islebackCall.ts';
import { BEATS, isle, onIsle, stepIsle, toIsle } from './islebackHere.ts';
import bodyFile from './range/isleback-body.bin?url';
import skinFile from './range/isleback-skin.avif?url';
import skinSmall from './range/isleback-skin.small.avif?url';
import lieFile from './range/isleback-lie.avif?url';
import lieSmall from './range/isleback-lie.small.avif?url';
import { shedWater } from './islebackFalls.ts';
import { HOME, PART, POND, shapeOf } from './islebackShape.ts';
import { WOOD, islebackTurf, pastHero, type Light } from './islebackWood.ts';
import { layerAt } from './groundLook.ts';
import { LAYER } from './groundLayers.ts';
import { loadPlace } from '../render/placeModels.ts';
import { createPlaceNodeMaterial } from '../render/placeNodeMaterial.ts';
import houseFile from '../render/models/building-cabin.glb?url';
import { carriedTrees } from '../render/trees/carriedTrees.ts';

/** How long before it is over the fire it calls. */
const CALLS = 96;
/** From head to tail, and out to the tip of a wing (scripts/art/bake-isleback.py). */
const HEAD = -62, LONG = 140, SPAN = 78;
/** So far out from its spine its back is stiff, metres: the land lies there, and its wings begin. */
const STIFF = 30;

const FILES = { skin: SMALL ? skinSmall : skinFile, lie: SMALL ? lieSmall : lieFile };
async function picture(name: 'skin' | 'lie') {
  const plain = await askAgain(() => new THREE.TextureLoader().loadAsync(FILES[name])) as unknown as THREE.Texture<ImageBitmap>;
  Object.assign(plain, { name: `isleback ${name}`, flipY: false, anisotropy: 4 });
  return packPhoto(plain);
}
const shape = () => askAgain(async () => {
  const answer = await fetch(bodyFile);
  if (!answer.ok || !answer.body) throw new Error(`the Isleback: ${answer.status}`);
  return shapeOf(await new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
});

class Hide extends MeshBasicNodeMaterial {
  // It moved with its mesh since the last picture, and its wings hardly: the filter over time looks for each point where the mesh was.
  override setupPosition(builder: NodeBuilder) {
    const p = super.setupPosition(builder);
    if (looksBack(builder)) positionPrevious.assign(positionLocal);
    return p;
  }
}

/** How far off the trees on it are the game's own, metres, by tier. */
const WOOD_TO: Readonly<Record<Tier, number>> = { low: 70, med: 115, high: 160 };

export interface Isleback { mesh: THREE.Mesh; /** As it is this frame, `there` how much of it the sky lets be seen, for an eye that looks `ahead`, on this tier, `who` this player's own feet, `dt` seconds. */ follow(there: number, eye: THREE.Vector3, ahead: THREE.Vector3, tier: Tier, who: Readonly<Point> | null, dt: number): void; dispose(): void }
export async function loadIsleback(): Promise<Isleback> {
  const [geometry, skin, lie, house] = await Promise.all([shape(), picture('skin'), picture('lie'), loadPlace(houseFile).then(({ near }) => near ?? null, () => null)]);
  const beat = uniform(0), key = uniform(new THREE.Color()), keyDir = uniform(new THREE.Vector3(0, 1, 0)), sky = uniform(new THREE.Color()), land = uniform(new THREE.Color()), dark = uniform(0), here = uniform(0), real = uniform(0), homely = uniform(0), passer = uniform(new THREE.Vector4(0, 0, 0, 0)), turned = uniform(new THREE.Matrix3());

  /** How far a point is lifted by the beat of its wings, which runs out along them and back down its tail. */
  const lift = Fn(([x, z, ago]: [Float, Float, Float]) => {
    const r = clamp(abs(x).sub(STIFF).div(SPAN - STIFF), 0, 1), s = z.sub(HEAD).div(LONG), aft = smoothstep(0.7, 1, s), then = beat.sub(ago.mul(BEATS));
    return pow(r, 1.8).mul(13).mul(sin(then.sub(r.mul(1.9)).sub(z.mul(0.016)))).add(aft.mul(aft).mul(6).mul(sin(then.sub(2.3).sub(s.mul(1.4)))));
  }) as unknown as (x: Float, z: Float, ago: Float) => Float;
  const now0 = float(0) as unknown as Float, at = positionLocal, up = lift(at.x, at.z, now0), slope = vec2(lift(at.x.add(1), at.z, now0).sub(up), lift(at.x, at.z.add(1), now0).sub(up));
  const kind = varying(attribute<'float'>('kind', 'float')), hue = varying(attribute<'vec4'>('hue', 'vec4')).xyz, own = varying(at as unknown as Vec3), bent = varying(slope), stood = varying(normalLocal as unknown as Vec3);
  const m = new Hide();
  m.name = 'isleback';
  // Its throat fills and sinks, slower than its wings beat.
  const breath = smoothstep(17, 6, abs(at.x)).mul(smoothstep(-60, -40, at.z)).mul(smoothstep(14, -14, at.z)).mul(smoothstep(0, -7, at.y)).mul(sin(beat.mul(0.61)).mul(0.9).add(0.5));
  // A weed that trails from its hem has where it is along itself, and its lot, in place of a colour: it streams and sways, the end the most.
  const told0 = attribute<'vec4'>('hue', 'vec4'), weed = smoothstep(3.5, 3.6, attribute<'float'>('kind', 'float')), along = told0.y, stir = beat.mul(1.9).sub(along.mul(4.2)).add(told0.x.mul(40));
  m.positionNode = vec3(at.x.add(sin(stir).mul(along).mul(weed).mul(1.7)), at.y.add(up).sub(breath).add(sin(stir.mul(0.83).add(2)).mul(along).mul(weed).mul(1.5)), at.z);
  m.colorNode = Fn(() => {
    const x = own.x, z = own.z, n = normalize(stood).toVar(), built = kind.greaterThan(0.5), side = sign(x);
    // Its picture is taken from over it, from under it and from the side. From under it there is half of it: right at its middle the picture beside would be read too, a dark hair down its belly.
    const row = z.add(80).div(160), over = vec2(x.add(80).div(320), row), under = vec2(max(abs(x), 0.7).div(320).add(0.5), row), beside = vec2(own.y.add(16).div(320).add(0.75), row);
    const dx = vec2(dFdx(x).div(320), dFdx(row)), dy = vec2(dFdy(x).div(320), dFdy(row)), dug = vec2(x.sub(POND.x).div(POND.wide), z.sub(POND.z).div(POND.long)), flat = max(smoothstep(0.86, 0.66, abs(n.x)), select(dot(dug, dug).lessThan(2.4).and(own.y.greaterThan(4)), float(1), float(0))).toVar(), at1 = select(n.y.greaterThan(-0.05), over, under);
    const look = (t: THREE.Texture) => mix(texture(t, beside).grad(vec2(dFdx(own.y).div(320), dFdx(row)), vec2(dFdy(own.y).div(320), dFdy(row))), texture(t, at1).grad(dx, dy), flat);
    const paint = look(skin).toVar(), told = look(lie).xyz.mul(2).sub(1).toVar();
    // Close by, the land on it is the land's own ground: turf where its picture is green, crag where it is grey, trodden earth where it is sand.
    const off = length(cameraPosition.sub(positionWorld)), ground = select(built, float(0), smoothstep(0.01, 0.05, paint.r.sub(paint.b)).mul(smoothstep(70, 16, off))).toVar();
    const wx = vec3(dFdx(x), dFdx(own.y), dFdx(z)), wy = vec3(dFdy(x), dFdy(own.y), dFdy(z));
    If(ground.greaterThan(0.01), () => {
      const steep = smoothstep(0.74, 0.6, abs(n.y)).mul(smoothstep(0.02, 0.06, paint.g.sub(paint.b))).toVar(), upright = abs(n.y).lessThan(0.7).or(steep.greaterThan(0.5)).toVar(), alongX = abs(n.x).greaterThan(abs(n.z)), on = (p: Vec3) => select(upright, vec2(select(alongX, p.z, p.x), p.y.negate()), p.xz) as Vec2;
      const layer = select(paint.g.greaterThan(paint.r.mul(1.04)).and(steep.lessThan(0.5)), float(LAYER.turf), select(paint.r.greaterThan(paint.b.mul(1.2)), float(LAYER.path), float(LAYER.crag)));
      const { rel, lean } = layerAt(on(own), on(wx), on(wy), layer);
      // Too steep for turf it is bare rock with moss on it.
      paint.assign(vec4(mix(paint.rgb, mix(vec3(0.5, 0.47, 0.43), paint.rgb, 0.3), steep.mul(ground)).mul(mix(vec3(1), sqrt(max(rel, 0)), ground)), paint.a));
      told.addAssign(select(upright, vec3(lean.x, lean.y.negate(), 0), vec3(lean.x, 0, lean.y)).mul(ground).mul(0.6));
    });
    const mirrored = select(flat.greaterThan(0.5).and(n.y.greaterThan(-0.05)), float(1), side), fine = vec3(told.x.mul(mirrored), told.y, told.z);
    const face = select(built, n, normalize(fine.add(n.mul(0.35)))).toVar();
    face.assign(normalize(turned.mul(vec3(face.x.sub(bent.x.mul(face.y)), face.y, face.z.sub(bent.y.mul(face.y))))));
    const trails = kind.greaterThan(3.5), leafy = kind.greaterThan(0.5).and(kind.lessThan(1.5)), tufts = texture(cloths.cloth, vec2(own.x.add(own.z.mul(0.6)), own.y.mul(1.2).add(own.z.mul(0.5))).div(5.5)).toVar();
    const albedo = select(trails, mix(vec3(0.03, 0.12, 0.1), vec3(0.16, 0.42, 0.3), hue.y), select(built, hue.mul(hue).mul(select(leafy, tufts.g.mul(1.5).add(0.3), float(1))), paint.rgb.mul(paint.rgb))).toVar(), beast = select(built, float(0), smoothstep(16, 28, abs(x)).mul(smoothstep(24, 14, own.y)));
    // The sun, past the clouds; what comes through a wing held against it; the sky; and from under it the land's own
    // light, and the sun again off the meadows.
    const sun = dot(face, keyDir), rays = key.mul(cloudShadowNode(positionWorld, keyDir as unknown as Vec3, float(0.7))).mul(select(kind.greaterThan(3.5), float(1), pastHero(own)));
    // Out along a wing it is thin as a leaf: the light stands in it, but for the long fingers that hold it up.
    const r = clamp(abs(x).sub(6).div(SPAN - 6), 0, 1), lead = r.pow(1.75).mul(57).sub(36), trail = float(21).sub(sin(r.mul(2.7)).mul(9)), chord = clamp(z.sub(lead).div(max(trail.sub(lead), 1)), 0, 1);
    const fingers = pow(abs(cos(atan(z.sub(4), abs(x)).mul(17))), 14).mul(smoothstep(0.02, 0.3, r)), thin = max(smoothstep(0.1, 0.75, r), smoothstep(0.55, 1, chord).mul(smoothstep(0.03, 0.2, r))).mul(beast).mul(fingers.mul(0.62).oneMinus());
    const through = max(sun.negate(), 0).pow(0.6).mul(thin);
    const light = rays.mul(smoothstep(-0.12, 1, sun).mul(1.06)).add(mix(land, sky, smoothstep(-0.75, 0.8, face.y))).add(rays.mul(vec3(0.38, 0.33, 0.24)).mul(max(face.y.negate(), 0)).mul(max(keyDir.y, 0)));
    const eye = normalize(cameraPosition.sub(positionWorld)), half = normalize(eye.add(keyDir)), wet = pow(max(dot(face, half), 0), 36).mul(0.3).add(pow(float(1).sub(max(dot(face, eye), 0)), 4).mul(0.12)).mul(select(built, float(0), smoothstep(0.35, 0.2, paint.g.sub(paint.b))));
    // By night its freckles shine, and a slow light runs through them from its head to its tail; and somebody is at home.
    const run = sin(z.mul(0.055).sub(beat.mul(0.9))).mul(0.5).add(0.5), stars = paint.a.mul(select(built, float(0), float(1))).mul(run.mul(run).mul(0.85).add(0.3)).mul(dark);
    const lit = select(trails, vec3(0.3, 1.3, 1.9).mul(smoothstep(0.8, 1, hue.y).mul(hue.z).mul(dark).mul(1.6)), select(kind.greaterThan(2.5), vec3(2.6, 1.25, 0.4).mul(dark.mul(0.9).add(0.1)), vec3(0)));
    return vec4(albedo.mul(light).add(rays.mul(vec3(0.1, 0.36, 0.4).add(albedo.mul(0.35))).mul(through)).add(rays.mul(wet)).add(vec3(0.16, 0.62, 0.95).mul(stars).mul(2.1)).add(lit), 1);
  })() as unknown as Node<'vec4'>;
  // A crown is leaves and not a ball: where it turns away from the eye it is ragged, and the sky is seen between them.
  m.maskNode = Fn(() => {
    const grain = interleavedGradientNoise(screenCoordinate.xy) as unknown as Float, is = (part: number) => abs(kind.sub(part)).lessThan(0.04), through = smoothstep(7.5, 4.5, length(own.sub(passer.xyz))).mul(passer.w).mul(select(kind.lessThan(0.5), float(1), float(0))), gives = select(is(PART.leaves).or(is(PART.trunk)), real, select(is(PART.house).or(is(PART.pane)), homely, float(0)));
    const leafy = kind.greaterThan(0.5).and(kind.lessThan(1.5)), turnedAway = abs(dot(normalize(turned.mul(stood)), normalize(cameraPosition.sub(positionWorld))));
    const leaves = leafy.not().or(texture(cloths.cloth, vec2(own.x.sub(own.z.mul(0.7)), own.y.add(own.z.mul(0.4))).div(4)).r.mul(1.25).sub(0.32).lessThan(turnedAway));
    return leaves.and(here.greaterThan(grain.mul(0.98))).and(grain.greaterThanEqual(max(gives, through))); // into the haze, point by point, out of the way of the real trees and the house, and round whoever goes through a wing
  })() as unknown as Node<'bool'>;
  m.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry, m);
  Object.assign(mesh, { name: 'isleback', castShadow: false, receiveShadow: false, visible: false });
  const swum = uniform(0), water = shedWater({ lift, time: swum as unknown as Float, rays: key as unknown as Vec3, dome: sky as unknown as Vec3, sun: keyDir as unknown as Vec3, here: here as unknown as Float });
  mesh.add(water.mesh);
  const light: Light = { key: key as unknown as Vec3, keyDir: keyDir as unknown as Vec3, sky: sky as unknown as Vec3 }, turf = islebackTurf(geometry, skin, light), was = new THREE.Vector3(NaN, 0, 0), back = new THREE.Quaternion(), sun = new THREE.Vector3(), near = new THREE.Vector3(), feet = new THREE.Vector3(), looks = new THREE.Vector3();
  mesh.add(turf.group);
  // Somebody's house: the healer's own kind of cottage, where its picture has a small one of four walls.
  const walls = house && new THREE.Mesh(house, createPlaceNodeMaterial({ opens: true }));
  if (walls) { walls.name = 'isleback-house'; walls.position.set(HOME.x, HOME.y, HOME.z); walls.rotation.y = HOME.turn; walls.userData.lit = 1; walls.visible = false; mesh.add(walls); }
  carriedTrees.list = WOOD; carriedTrees.version += 1; carriedTrees.step = stepIsle;

  let heard = 0, readied = 0;
  return {
    mesh,
    follow(there, eye, ahead, tier, who, dt) {
      const { pose, way, t, seconds } = isle;
      if (!way) { mesh.visible = carriedTrees.wanted = false; islebackAt.value.w = 0; return; }
      if (readied !== way.visit.at) { readied = way.visit.at; readyCall(); }
      there *= pose.here;
      mesh.visible = there > 0; here.value = there;
      islebackAt.value.set(isle.place.x, isle.place.y, isle.place.z, there * islebackDark.share); islebackHeads.value.copy(pose.heads);
      // Once a visit, as it comes over the ridge.
      if (heard !== way.visit.at && there > 0.9 && t > -CALLS && t < 0) { heard = way.visit.at; callOver(isle.place.distanceTo(eye)); }
      const off = isle.place.distanceTo(eye);
      carriedTrees.wanted = there > 0.95 && off < WOOD_TO[tier] * (carriedTrees.wanted ? 1.1 : 1);
      if (!mesh.visible) return;
      mesh.position.copy(isle.place);
      mesh.quaternion.copy(isle.lies);
      mesh.updateMatrixWorld();
      carriedTrees.at.copy(mesh.matrixWorld);
      if (Number.isFinite(was.x)) carriedTrees.went.subVectors(isle.place, was);
      if (!(carriedTrees.went.lengthSq() < 4)) carriedTrees.went.set(0, 0, 0);
      was.copy(isle.place);
      real.value = carriedTrees.wanted && carriedTrees.drawn ? Math.min(1, real.value + dt * 2) : 0;
      turned.value.setFromMatrix4(mesh.matrixWorld);
      beat.value = seconds * BEATS; swum.value = seconds % 3600; water.hang(mesh.quaternion, pose.pace * GAME_UNITS_PER_SECOND);
      const f = skyFrameRef.current;
      key.value.copy(f.keyColor).multiplyScalar(f.keyIntensity / Math.PI); keyDir.value.fromArray(f.keyDir);
      sky.value.copy(f.hemiSky).multiplyScalar(f.hemiIntensity / Math.PI);
      sky.value.r += f.ambient.r * f.ambientIntensity / Math.PI; sky.value.g += f.ambient.g * f.ambientIntensity / Math.PI; sky.value.b += f.ambient.b * f.ambientIntensity / Math.PI;
      const lie = Math.max(0, f.keyDir[1]!) * 0.42; land.value.setRGB(key.value.r * 0.86 * lie + sky.value.r * 0.5, key.value.g * lie + sky.value.g * 0.52, key.value.b * 0.72 * lie + sky.value.b * 0.54);
      turf.group.visible = off < WOOD_TO[tier];
      // Its wings bear nobody: they open like mist round whoever falls through one.
      if (who) { toIsle(who, feet); passer.value.set(feet.x, feet.y + 1, feet.z, Math.abs(feet.x) > STIFF + 1 || feet.z > 41 || feet.z < -53 ? 1 : 0); }
      homely.value = walls && turf.group.visible ? Math.min(1, homely.value + dt * 2) : 0;
      if (walls) walls.visible = homely.value > 0;
      if (turf.group.visible) turf.near(toIsle(eye, near), looks.copy(ahead).applyQuaternion(back.copy(isle.lies).invert()), who && onIsle(who) ? toIsle(who, feet) : null, sun.fromArray(f.keyDir).applyQuaternion(back), tier);
      dark.value = 1 - THREE.MathUtils.smoothstep(f.daylight, 0.08, 0.55);
    },
    dispose() { islebackAt.value.w = 0; carriedTrees.wanted = false; carriedTrees.step = null; turf.dispose(); house?.dispose(); (walls?.material as THREE.Material | undefined)?.dispose(); geometry.dispose(); m.dispose(); water.dispose(); skin.dispose(); lie.dispose(); },
  };
}
