// look.ts: how the Wanderer looks (world/wanderer.ts): grey stones that time has rounded (sculpt.ts), gold in the seams between them, which a slow light runs up through from every foot
// that comes down, and turf on its back and its brow. One mesh, one draw.
import * as THREE from 'three';
import { MeshStandardNodeMaterial, type Node, type NodeBuilder } from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraViewMatrix, clamp, mx_noise_vec3, dFdx, dFdy, exp, float, int, ivec2, length, max, min, mix, normalLocal, normalize, positionGeometry, positionPrevious, positionView, positionWorld, select, sign, sin, smoothstep, textureLoad, uniformArray, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { Float, Vec2, Vec3, Vec4 } from '../../types/nodes.ts';
import { layerAt } from '../../world/groundLook.ts';
import { LAYER } from '../../world/groundLayers.ts';
import { tufts } from '../cutLeaf.ts';
import { cloudShadeNode } from '../landNodes.ts';
import { sunDirRef } from '../mood.ts';
import { looksBack } from '../windNode.ts';
import { BONES, BOULDER, STONE_FLOATS, WARP, type Sculpted } from './sculpt.ts';

/** Where its eyes are in its head, and what else is told the material. */
const EYES = [3.5, 0.8, 6.1] as const;
const HEAD = BONES.indexOf('head');
/** The light that runs up from a foot, metres a second. */
const RUNS = 17;
const lin = (hex: string) => vec3(...new THREE.Color(hex).toArray());

/** Texels across its table of stones, two to a stone. */
const WIDE = 256;
/** What it is made of, for the card: its skin, and the table of the stones in it. */
function skinOf(shape: Sculpted) {
  const skin = new THREE.BufferGeometry(), high = Math.ceil(((shape.stones.length / STONE_FLOATS) * 2) / WIDE), data = new Float32Array(WIDE * high * 4);
  skin.setAttribute('position', new THREE.BufferAttribute(shape.place, 3));
  skin.setAttribute('facing', new THREE.BufferAttribute(shape.facing, 4, true));
  skin.setAttribute('near', new THREE.BufferAttribute(shape.near, 4, false));
  skin.setAttribute('told', new THREE.BufferAttribute(shape.told, 4, false));
  data.set(shape.stones);
  const table = new THREE.DataTexture(data, WIDE, high, THREE.RGBAFormat, THREE.FloatType);
  table.needsUpdate = true;
  return { skin, table };
}
type Skin = ReturnType<typeof skinOf>;

export function makeWandererBody(shape: Sculpted) {
  const first = skinOf(shape), skins = [first], stones = textureLoad(first.table);
  /** Its bones as they are, and as they were a picture ago. */
  const now = Array.from(BONES, () => new THREE.Matrix4()), was = Array.from(BONES, () => new THREE.Matrix4()), bones = uniformArray(now, 'mat4'), before = uniformArray(was, 'mat4');
  /** Seconds since each of its feet came down (left fist, right fist, left foot, right foot); how dark it is, 0 to 1. */
  const fell = uniform(new THREE.Vector4(99, 99, 99, 99)), dark = uniform(0), time = uniform(0), sleeps = uniform(0);
  // Asleep its light is low and comes and goes with its breath, and its eyes are shut.
  const m = new MeshStandardNodeMaterial({ roughness: 0.93, metalness: 0 });
  m.name = 'wanderer';
  m.userData.openSky = true; // render/skyLightNode.ts

  const told = attribute<'vec4'>('told', 'vec4'), bone = int(told.x.add(0.5)), given = attribute<'vec4'>('facing', 'vec4');
  m.positionNode = Fn((_: unknown, builder: NodeBuilder) => {
    const p = vec4(positionGeometry, 1), b = bones.element(bone) as unknown as Node<'mat4'>;
    if (looksBack(builder)) positionPrevious.assign((before.element(bone) as unknown as Node<'mat4'>).mul(p).xyz);
    normalLocal.assign(b.mul(vec4(given.xyz, 0)).xyz);
    return b.mul(p).xyz;
  })();

  const own = varying(positionGeometry, 'vOwn') as unknown as Vec3, near = varying(attribute<'vec4'>('near', 'vec4'), 'vNear').setInterpolation('flat') as unknown as Vec4, which = varying(told.x, 'vBone').setInterpolation('flat') as unknown as Float;
  const stands = varying(given.xyz, 'vStands') as unknown as Vec3, turf0 = varying(given.w, 'vTurf') as unknown as Float, open = varying(told.y.div(255), 'vOpen') as unknown as Float;
  // How long ago the foot of the limb it is of came down, for the light that runs up from there: where that light is now, and how much is left of it.
  const limb = int(told.z.add(0.5)), ago = select(limb.equal(0), fell.x, select(limb.equal(1), fell.y, select(limb.equal(2), fell.z, fell.w))), up0 = told.w.mul(0.25), runs = varying(vec2(up0.sub(ago.mul(RUNS)), exp(up0.div(-34))), 'vRuns');
  const stone = (i: Float) => { const k = int(i.add(0.5)).mul(2); return stones.load(ivec2(k.mod(WIDE), k.div(WIDE))) as unknown as Vec4; };

  /** How far a point is from the nearest crack and from the nearest edge of its boulder, where the gold is, and which way the crack lies. */
  const seams = Fn(() => {
    const p = own, by = float(WARP);
    const w = vec3(
      p.x.add(by.mul(sin(p.y.mul(0.9).add(p.z.mul(0.5))).add(sin(p.y.mul(2.3).sub(p.x.mul(1.1))).mul(0.4)))),
      p.y.add(by.mul(sin(p.z.mul(0.8).add(p.x.mul(0.6))).add(sin(p.z.mul(2.1).add(p.x.mul(1.7))).mul(0.4)))),
      p.z.add(by.mul(sin(p.x.mul(0.85).sub(p.y.mul(0.55))).add(sin(p.x.mul(2.2).add(p.y.mul(1.3))).mul(0.4)))),
    ).toVar();
    const all = [near.x, near.y, near.z, near.w].map((i) => stone(i).toVar()), boulder = all.map((s) => s.w.add(2).div(BOULDER).floor().toVar()), d = all.map((s, i) => length(w.sub(s.xyz)).sub(s.w.sub(boulder[i]!.mul(BOULDER))).toVar());
    const one = min(min(d[0]!, d[1]!), min(d[2]!, d[3]!)).toVar(), first = vec3(0).toVar(), mine = float(0).toVar();
    all.forEach((s, i) => { If(d[i]!.lessThanEqual(one), () => { first.assign(s.xyz); mine.assign(boulder[i]!); }); });
    const crack = float(1e3).toVar(), gold = float(1e3).toVar(), next = vec3(0).toVar();
    all.forEach((s, i) => { If(d[i]!.greaterThan(one), () => {
      const e = d[i]!.sub(one).mul(0.5).toVar();
      If(e.lessThan(crack), () => { crack.assign(e); next.assign(s.xyz); });
      If(boulder[i]!.sub(mine).abs().greaterThan(0.5), () => { gold.assign(min(gold, e)); });
    }); });
    // The way over the seam in two numbers: an octahedron's face, unfolded.
    const n = normalize(next.sub(first)).toVar(), flat = n.xy.div(abs(n.x).add(abs(n.y)).add(abs(n.z)));
    return vec4(crack, gold, select(n.z.lessThan(0), abs(flat.yx).oneMinus().mul(sign(flat)), flat));
  });
  const seam = seams().toVar(), off = seam.x, vein = seam.y, fold = seam.zw as unknown as Vec2, deep = float(1).sub(abs(fold.x)).sub(abs(fold.y)), under = max(deep.negate(), 0);
  const toward = normalize(vec3(fold.x.sub(sign(fold.x).mul(under)), fold.y.sub(sign(fold.y).mul(under)), deep)) as unknown as Vec3;
  const eyeAt = own.sub(vec3(select(own.x.greaterThan(0), float(EYES[0]), float(-EYES[0])), EYES[1], EYES[2])), isHead = abs(which.sub(HEAD)).lessThan(0.5), eye = select(isHead, smoothstep(1.55, 0.95, length(eyeAt.mul(vec3(0.8, 1.35, 0.8)))), float(0)).toVar();
  // Its own grain: the land's crag, laid on it from whichever side it is seen; and turf where that has grown.
  const side = abs(stands), uvOf = (p: Vec3): Vec2 => select(side.y.greaterThan(max(side.x, side.z)), p.xz, select(side.x.greaterThan(side.z), p.zy, p.xy)) as unknown as Vec2;
  const wx = vec3(dFdx(own.x), dFdx(own.y), dFdx(own.z)), wy = vec3(dFdy(own.x), dFdy(own.y), dFdy(own.z));
  const rough = layerAt(uvOf(own).mul(0.42), uvOf(wx).mul(0.42), uvOf(wy).mul(0.42), float(LAYER.crag)), rock = { rel: rough.rel.toVar(), lean: rough.lean.toVar() };
  const sod = layerAt(uvOf(own).mul(0.5), uvOf(wx).mul(0.5), uvOf(wy).mul(0.5), float(LAYER.turf)), grass = { rel: sod.rel.toVar(), lean: sod.lean.toVar() };
  // By a few steps that grain is a blur, and most who see it so are up there with it or stand before it as it sleeps: the same crag lies over it once more, five times as fine, and between
  // the two it swells by a hand's breadth. (how light it is, its lean in x and in z)
  const close = smoothstep(26, 7, length(positionView)).toVar();
  const fine = Fn(() => {
    const f = vec3(1, 0, 0).toVar();
    If(close.greaterThan(0.01), () => { const l = layerAt(uvOf(own).mul(2.2).add(0.37), uvOf(wx).mul(2.2), uvOf(wy).mul(2.2), select(turf0.greaterThan(0.5), float(LAYER.turf), float(LAYER.crag))); f.assign(vec3(mix(float(1), l.rel.g, close), l.lean.mul(close))); });
    return f;
  })().toVar();
  const patch = sin(own.x.mul(0.7).add(sin(own.z.mul(0.9)))).mul(sin(own.y.mul(0.8).add(own.z.mul(0.4)))).mul(0.5).add(0.5);
  const up = varying(normalLocal.y, 'vUp') as unknown as Float;
  // Moss lies on what looks up, and in the shade of the seams.
  const moss = smoothstep(0.42, 0.95, up.add(patch.mul(0.5)).add(rock.rel.g.sub(1).mul(0.35)).add(fine.x.sub(1).mul(0.3))).mul(0.85).toVar(), turf = smoothstep(0.42, 0.6, turf0.add(rock.rel.g.sub(1).mul(0.2))).toVar();
  const groove = max(exp(off.div(0.26).pow(2).negate()).mul(0.6), exp(vein.div(0.45).pow(2).negate())).mul(turf.oneMinus()).toVar();

  m.colorNode = Fn(() => {
    const grey = mix(lin('#8d8474'), lin('#c4b8a2'), patch).mul(rock.rel.mul(0.8).add(0.3)).toVar();
    grey.mulAssign(mix(float(1), float(0.55), exp(off.div(0.3).pow(2).negate())).mul(mix(float(1), float(0.42), exp(vein.div(0.9).pow(2).negate())))); // what lies deep is dark
    // What faces down on it is dark and what faces up is light, in the shade too, where no lamp shows its relief.
    const leans = rock.lean.y.mul(1.1).add(fine.z), upright = side.y.lessThanEqual(max(side.x, side.z));
    grey.mulAssign(fine.x.mul(0.7).add(0.3).mul(select(upright, clamp(leans.mul(-0.55).add(1), 0.45, 1.45), float(1))));
    const green = mix(lin('#38501a'), lin('#7f9a34'), rock.rel.g.mul(0.5)).toVar();
    If(close.greaterThan(0.01).and(moss.greaterThan(0.02)), () => { green.mulAssign(tufts(own).mul(close).mul(0.32).add(1)); });
    const sward = mix(lin('#4a7a24'), lin('#a4bf49'), patch.mul(0.7).add(grass.rel.g.mul(0.2))).mul(grass.rel.mul(0.7).add(0.3)).toVar();
    // By the eye it is a short sward of its own, and between its long blades (turf.ts) one looks down into shade.
    If(close.greaterThan(0.01).and(turf.greaterThan(0.02)), () => { sward.mulAssign(mix(vec3(1), vec3(0.74, 0.8, 0.7).mul(fine.x.mul(1.1).sub(0.1)).mul(tufts(own).mul(0.42).add(1)), close)); });
    return vec4(mix(mix(grey, green, moss.mul(groove.mul(0.5).oneMinus())), sward, turf).mul(open.mul(0.55).add(0.45)), 1);
  })();
  m.normalNode = Fn(() => {
    const n = normalize(stands.add(toward.mul(groove.mul(1.5))).add(mx_noise_vec3(own.mul(0.9)).mul(0.3))).toVar(), lean = (mix(rock.lean.mul(1.1).add(fine.yz), grass.lean.mul(0.7).add(fine.yz.mul(1.2)), turf) as unknown as Vec2).toVar();
    const top = side.y.greaterThan(max(side.x, side.z)), across = side.x.greaterThan(side.z);
    n.assign(normalize(n.add(select(top, vec3(lean.x, 0, lean.y), select(across, vec3(0, lean.y.negate(), lean.x), vec3(lean.x, lean.y.negate(), 0))).mul(0.8))));
    const b = bones.element(int(which.add(0.5))) as unknown as Node<'mat4'>;
    return normalize(cameraViewMatrix.mul(vec4(b.mul(vec4(n, 0)).xyz, 0)).xyz);
  })();
  m.emissiveNode = Fn(() => {
    // The gold: a thread by day, a glow by night. Where a foot has just come down it runs up from there.
    const thick = sin(own.x.mul(0.31).add(own.y.mul(0.43))).mul(sin(own.z.mul(0.37).sub(own.y.mul(0.21)))).mul(0.13).add(0.17).add(length(positionView).mul(0.0007)), thread = smoothstep(thick.add(0.1), thick.mul(0.35), vein), glow = exp(vein.div(0.85).negate());
    const breath = mix(sin(time.mul(0.7).add(own.y.mul(0.12))).mul(0.14).add(0.86), sin(time.mul(0.52)).mul(0.24).add(0.34), sleeps), gold = mix(vec3(1, 0.4, 0.05), vec3(1, 0.56, 0.13), thread);
    const seen = thread.mul(mix(float(1.05), float(2.2), dark)).add(glow.mul(mix(float(0.05), float(0.4), dark))).mul(turf.oneMinus()).mul(breath.add(exp(runs.x.div(3.6).pow(2).negate()).mul(runs.y).mul(mix(float(2.4), float(4), dark))));
    return gold.mul(seen).add(vec3(1, 0.68, 0.26).mul(eye).mul(mix(float(2.2), float(4), dark)).mul(sleeps.oneMinus()));
  })();
  m.aoNode = open.mul(0.6).add(0.4);
  const sun = uniform(sunDirRef.current).onRenderUpdate(() => sunDirRef.current) as unknown as Vec3, cloud = cloudShadeNode(positionWorld, sun);
  m.receivedShadowNode = Fn(([shadow]: [Vec3]) => shadow.mul(cloud)) as unknown as () => Node; // called with the shadow

  const mesh = new THREE.Mesh(first.skin, m);
  mesh.name = 'wanderer'; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
  return {
    mesh, now, was, fell, dark, time, sleeps, first,
    /** Another shape of it, finer or coarser. */
    skin(of: Sculpted): Skin { const one = skinOf(of); skins.push(one); return one; },
    /** It stands in `one` from now on. One mesh and one material wear them by turns: a second body would have a shader of its own, and be gone from the picture while that is written. */
    wear({ skin, table }: Skin) { mesh.geometry = skin; stones.value = table; },
    dispose() { m.dispose(); for (const { skin, table } of skins) { skin.dispose(); table.dispose(); } },
  };
}
export type WandererBody = ReturnType<typeof makeWandererBody>;
