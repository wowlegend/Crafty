import { MeshBasicNodeMaterial } from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  Fn, If, Discard, abs, attribute, cameraProjectionMatrix, clamp, dot, exp, float, floor, fract, frontFacing, fwidth, int, length, max, min, mix,
  cameraWorldMatrix, modelViewMatrix, positionGeometry, pow, select, sin, smoothstep, uniform, uniformArray, varying, vec2, vec3, vec4,
} from 'three/tsl';
import * as THREE from 'three';
import { cracks, fbm } from './grain.ts';
import { sight } from './seeThroughNode.ts';

// hazardMarkMaterial.ts: the monsters' marks on the ground (systems/MobHazardSystem.tsx): every ring, lane and burning patch is one
// sheet of one mesh (groundDrape.ts lays them), drawn from its cell and its slot's numbers. Danger is one language: hot red-orange,
// an outline at the full reach from the first moment, ground that cracks open with fire under it until it meets that outline at the strike, and a low wall of light on the rim, which
// is what an eye near the ground sees of a ring ten metres off. Colours leave here multiplied by their own opacity, so a mark both
// covers bright grass by day and glows by night.

/** The sheets one mesh holds: twelve marks, then eight fires. */
export const MARK_SLOTS = 20;
/** What a slot draws, uMark.x. */
export const MARK_LOOK = Object.freeze({ ring: 0, lane: 2, fire: 3 });

/** Colours already multiplied by their opacity, laid over the ground and never written to depth. */
export const PREMULTIPLIED = Object.freeze({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
});

/** What the system writes each frame. */
interface MarkUniforms {
  /** The hazards' clock, seconds. */
  uTime: { value: number };
  /** Each slot's look, reach (m), fill 0..1 and opacity. */
  uMark: { value: THREE.Vector4[] };
  /** Each slot's length (m), flash 0..1, seed, and the rim wall's height (m). */
  uMore: { value: THREE.Vector4[] };
}
export type HazardMaterial<U> = THREE.Material & { uniforms: U };

/** The uniforms' starting values, one vec4 of each kind a slot. */
function markSlots() {
  return Array.from({ length: MARK_SLOTS }, () => new THREE.Vector4());
}

const hash21 = Fn(([p]: [Node<'vec2'>]) => {
  const q = fract(p.xyx.mul(0.1031)).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return fract(q.x.add(q.y).mul(q.z));
});
const noise21 = Fn(([p]: [Node<'vec2'>]) => {
  const i = floor(p);
  const f0 = fract(p);
  const f = f0.mul(f0).mul(float(3).sub(f0.mul(2)));
  return mix(
    mix(hash21(i), hash21(i.add(vec2(1, 0))), f.x),
    mix(hash21(i.add(vec2(0, 1))), hash21(i.add(vec2(1, 1))), f.x), f.y);
});
/** Value noise, two octaves, for this material and the puffs' (render/hazardPuffMaterial.ts). */
export const rough = Fn(([p]: [Node<'vec2'>]) => noise21(p).mul(0.65).add(noise21(p.mul(2.3).add(7.1)).mul(0.35)));

/**
 * The ground where a blow will land: cracks with fire under them as far as it has filled, a first glow in them ahead of that, scorched earth between, and the outline of the whole.
 * `off`: metres inside that outline; `behind`: metres since the fill went by; `run`: 0 to 1, the heat that runs along the cracks; `step`: metres a dot covers; `n`: noise.
 */
export function brokenGround({ at, off, behind, run, step, n }: { at: Node<'vec2'>; off: Node<'float'>; behind: Node<'float'>; run: Node<'float'>; step: Node<'float'>; n: Node<'float'> }) {
  const torn = behind.add(n.sub(0.5).mul(0.9).mul(smoothstep(0, 0.6, off))).toVar();
  const inside = smoothstep(step.negate().sub(0.06), step.add(0.06), torn).toVar(), edge = inside.mul(exp(max(torn, 0).mul(-2.2))).toVar();
  const w = max(0.085, step.mul(1.5)).toVar(), rim = float(1).sub(smoothstep(w.mul(0.6), w.mul(n.mul(1.3).add(1)), off)).toVar(), near = exp(max(off, 0).mul(-2.8)).toVar();
  const broad = cracks(fbm(at.mul(0.85)), 15), fine = cracks(fbm(at.mul(2.3).add(5)), 9);
  const open = broad.add(fine.mul(0.45)).min(1.2).mul(inside.mul(0.85).add(run.mul(0.35)).add(near.mul(0.3)).add(0.14)).toVar();
  const light = mix(vec3(0.95, 0.045, 0.01), vec3(1.25, 0.42, 0.08), clamp(open.add(edge.mul(0.5)), 0, 1)).mul(open.mul(1.35).add(edge.mul(0.34)).add(near.mul(n.mul(0.3).add(0.12))).add(inside.mul(0.05)))
    .add(vec3(1.15, 0.13, 0.025).mul(rim));
  return { light, cover: clamp(rim.mul(0.85).add(inside.mul(n.mul(0.3).add(0.34))).add(open.mul(0.5)).add(0.05), 0, 0.9) };
}

/** The marks' material. Its uniforms are written each frame by the system. */
export function makeHazardMarkMaterial(): HazardMaterial<MarkUniforms> {
  const marks = markSlots(), mores = markSlots();
  const uMark = uniformArray<'vec4'>(marks, 'vec4');
  const uMore = uniformArray<'vec4'>(mores, 'vec4');
  const uTime = uniform(0);
  const aCell = attribute('aCell', 'vec4');
  const slot = int(aCell.w.add(0.5));
  const vCell = varying(aCell.xyz, 'vCell');
  const vMark = varying(uMark.element(slot), 'vMark');
  const vMore = varying(uMore.element(slot), 'vMore');

  const mv = modelViewMatrix.mul(vec4(positionGeometry.add(vec3(0, aCell.z.mul(uMore.element(slot).w), 0)), 1));
  const vStep = varying(cameraWorldMatrix.mul(vec4(mv.xyz.sub(sight.xyz), 0)).xz, 'vStep');
  const vNear = varying(length(mv.xyz).div(max(length(sight.xyz), 0.001)), 'vNear');
  const clip = cameraProjectionMatrix.mul(vec4(mv.xyz.mul(0.985), 1));

  const material = new MeshBasicNodeMaterial({ ...PREMULTIPLIED, forceSinglePass: true });
  material.vertexNode = select(uMark.element(slot).w.greaterThan(0), clip, vec4(0, 0, -99999, 1));
  material.colorNode = Fn(() => {
    const reach = vMark.y;
    const fill = vMark.z;
    const flash = vMore.y;
    const out1 = length(vCell.xy).toVar();
    // Every derivative is taken here, above the branches: WGSL takes none inside one.
    const px = fwidth(out1).toVar();
    const pa = fwidth(vCell.x).toVar();
    const pb = fwidth(vCell.y).toVar();
    const n = rough(vCell.xy.mul(1.6).add(vMore.z.mul(9)).add(vec2(uTime.mul(0.22), uTime.mul(-0.16)))).toVar();
    const color = vec3(0).toVar();
    const a = float(0).toVar();
    const cover = float(0.6).toVar();
    If(vCell.z.greaterThan(0.001), () => {
      const low = float(1).sub(vCell.z);
      a.assign(low.mul(low).mul(fill.mul(0.4).add(0.34)).mul(n.mul(0.6).add(0.7)).mul(mix(1, smoothstep(0.75, 1.1, vNear), sight.w)));
      color.assign(mix(vec3(0.95, 0.03, 0.008), vec3(1, 0.17, 0.025), low.mul(fill.mul(0.5).add(0.3))).mul(1.15));
      cover.assign(0.35);
    }).ElseIf(vMark.x.greaterThan(2.5), () => {
      const d = out1.div(reach);
      const charred = float(1).sub(smoothstep(0.72, 0.98, d.add(n.sub(0.5).mul(0.5)))).toVar();
      const vein = rough(vCell.xy.mul(2.6).add(vMore.z.mul(5))).toVar();
      const glow = pow(float(1).sub(abs(vein.mul(2).sub(1))), 7).mul(sin(uTime.mul(5).add(vein.mul(20)).add(vMore.z.mul(6))).mul(0.4).add(0.6));
      const w = max(0.07, px.mul(1.5));
      const rim = float(1).sub(smoothstep(w.mul(0.6), w.mul(1.4), abs(reach.sub(w).sub(out1)))).toVar();
      color.assign(vec3(1, 0.3, 0.05).mul(glow).mul(charred).mul(2.4).add(vec3(1, 0.06, 0.012).mul(rim).mul(1.1))
        .add(vec3(1, 0.22, 0.03).mul(charred).mul(float(1).sub(d)).mul(0.35)));
      a.assign(1);
      cover.assign(max(charred.mul(0.78), rim.mul(0.85)));
    }).Else(() => {
      const off = float(0).toVar(), behind = float(0).toVar(), step = float(0).toVar(), run = float(0).toVar();
      If(vMark.x.greaterThan(1.5), () => {
        step.assign(max(pa, pb));
        off.assign(min(reach.sub(abs(vCell.y)), min(vCell.x, vMore.x.sub(vCell.x))));
        behind.assign(vMore.x.mul(fill).sub(vCell.x));
        // Heat runs along the cracks the way the blow will go.
        run.assign(pow(fract(uTime.mul(1.1).sub(vCell.x.div(3.4))), 3));
      }).Else(() => {
        step.assign(px);
        off.assign(reach.sub(out1));
        behind.assign(reach.mul(fill).sub(out1));
        run.assign(pow(fract(uTime.mul(0.8).sub(out1.div(3.4))), 3));
      });
      const broken = brokenGround({ at: vCell.xy.add(vMore.z.mul(23)), off, behind, run, step, n });
      color.assign(broken.light);
      a.assign(1);
      cover.assign(broken.cover);
      If(flash.greaterThan(0), () => {
        a.assign(smoothstep(0, 0.35, n.mul(0.8).add(flash.mul(1.1)).sub(0.72)).mul(flash.mul(0.65).add(0.35)));
        // The fire leaps up through the cracks, and the earth between them stays earth.
        const open = clamp(broken.light.x.mul(0.8), 0, 1).toVar();
        color.assign(broken.light.mul(flash.mul(1.9).add(1)).add(vec3(1.5, 0.95, 0.4).mul(open.mul(open)).mul(flash.mul(flash)).mul(1.5)).add(vec3(0.42, 0.11, 0.02).mul(flash.mul(flash)).mul(n.add(0.3))));
        cover.assign(max(broken.cover, flash.mul(0.25).add(0.55)));
      });
    });
    a.assign(min(a, 1).mul(vMark.w).mul(mix(1, smoothstep(0.32, 0.74, length(vStep)), sight.w)));
    // A lens low in the grass is under the sheet, and from there it stood across the picture as a wall. (A lane's corners run the other way about.)
    const front = float(frontFacing), lane = float(abs(vMark.x.sub(MARK_LOOK.lane)).lessThan(0.5));
    If(a.lessThan(0.004).or(vCell.z.lessThan(0.001).and(abs(front.sub(lane)).greaterThan(0.5))), () => { Discard(); });
    return vec4(color.mul(a), cover.mul(a));
  })();
  material.name = 'monster marks';
  return Object.assign(material, { uniforms: { uTime, uMark: { value: marks }, uMore: { value: mores } } });
}

