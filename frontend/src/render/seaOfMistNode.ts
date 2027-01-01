import {
  Fn, If, attribute, cameraFar, cameraNear, cameraPosition, clamp, dot, exp, float, max, mix, normalize, perspectiveDepthToViewZ, positionView, positionWorld, pow, screenUV, smoothstep, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';
import { depthBehind } from './behindNodes.ts';
import { billowNode } from './cloudFieldNode.ts';
import { throughAirNode } from './heightFogNode.ts';
import type { SkyFrame } from './mood.ts';
import { driveSea } from './seaOfMist.ts';
import { skyUniforms as sky } from './skyDomeNodeMaterial.ts';
import { WIND_DIR } from './wind.ts';

// render/seaOfMist.ts drawn: one sheet of rings round the eye, from the farthest in, so that crest lies over crest with soft edges.

const much = uniform(0), under = uniform(0), level = uniform(0), eyeXZ = uniform(new THREE.Vector2()), run = uniform(new THREE.Vector3()), sunDir = uniform(new THREE.Vector3(0, 1, 0)), glow = uniform(new THREE.Color());

/** `level`: how near the eye is to its top, 1 to 0 from half a metre off to five. */
/** Its height over the mean at a place, metres: the long swell, and the heads that stand on it; and the curls of those, seen close by. */
const swell = (xz: Vec2) => billowNode(vec3(xz.add(run.xy).div(370), run.z)).x.sub(0.6).mul(13);
const heads = (xz: Vec2) => { const b = billowNode(vec3(xz.add(run.xy.mul(1.7)).div(118), run.z.mul(2.3))); return b.x.sub(0.6).mul(11).add(b.y.sub(0.6).mul(2.2)); };
const curls = (xz: Vec2) => { const b = billowNode(vec3(xz.add(run.xy.mul(2)).div(43), run.z.mul(5))); return b.x.sub(0.6).mul(3.4).add(b.y.sub(0.6).mul(1.1)); };
/** How `of` falls along x and z there, over `e` metres; `here` is its height at the place itself. */
const falls = (of: (xz: Vec2) => Float, xz: Vec2, here: Float, e: number) => vec2(here.sub(of(xz.add(vec2(e, 0)) as Vec2)), here.sub(of(xz.add(vec2(0, e)) as Vec2))).div(e);
/** Up to where the curls are drawn, metres, and from where the heads are asked for by the point and not by the ring. */
const CLOSE = 130;

function sheet(rings: number, spokes: number) {
  const NEAR = 0.4, FAR = 3400, at = new Float32Array((rings + 1) * (spokes + 1) * 3), index = new Uint32Array(rings * spokes * 6);
  for (let i = 0, p = 0; i <= rings; i++) for (let k = 0; k <= spokes; k++) {
    const r = NEAR * (FAR / NEAR) ** (i / rings), a = (k / spokes) * Math.PI * 2;
    at[p++] = Math.cos(a) * r; at[p++] = 0; at[p++] = Math.sin(a) * r;
  }
  // From the farthest ring in, so what is nearer is laid over what is farther.
  for (let i = rings - 1, p = 0; i >= 0; i--) for (let k = 0; k < spokes; k++) {
    const a = i * (spokes + 1) + k, b = a + spokes + 1;
    index[p++] = a; index[p++] = a + 1; index[p++] = b; index[p++] = b; index[p++] = a + 1; index[p++] = b + 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** `c` that much of the way to a grey as bright: mist is whiter than the clouds over it. */
const pale = (c: Vec3, much: number) => mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), much) as Vec3;

function look() {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }); // in the depths it would hide the grass behind it (render/sward asks the last picture's)
  m.name = 'sea of mist'; m.userData.still = true;
  const own = attribute('position', 'vec3') as Vec3, xz = own.xz.add(eyeXZ) as Vec2, far = own.xz.length();
  const long = swell(xz).toVar(), head = heads(xz).toVar();
  const broad = varying(vec4(falls(swell, xz, long, 9), long, 0), 'vMistSwell'), near = varying(vec4(falls(heads, xz, head, 3), head, 0), 'vMistHeads');
  // Its waves lie down far off, where a ring is wider than they are, and round the eye, which goes through it on one level.
  m.positionNode = vec3(own.x, long.mul(smoothstep(2600, 900, far)).add(head.mul(smoothstep(900, 220, far))).mul(smoothstep(6, 75, far)), own.z);
  m.colorNode = Fn(() => {
    const p = positionWorld, to = p.sub(cameraPosition).toVar(), d = to.length().toVar(), dir = to.div(d).toVar();
    // What stands behind it, or how deep one looks into it: its shores and what stands in it have no edge.
    const deep = perspectiveDepthToViewZ(depthBehind(screenUV).r, cameraNear, cameraFar).negate().add(positionView.z).mul(d.div(positionView.z.negate())).toVar();
    const slope = near.xy.toVar(), here = near.z.toVar();
    If(d.greaterThan(CLOSE), () => {
      const own = heads(p.xz).toVar(), k = smoothstep(CLOSE, CLOSE * 1.4, d).toVar();
      slope.assign(mix(slope, falls(heads, p.xz, own, 4).mul(smoothstep(1100, 300, d).mul(0.75).add(0.25)), k)); here.assign(mix(here, own, k));
    }).Else(() => {
      const own = curls(p.xz).toVar(), k = smoothstep(CLOSE, CLOSE * 0.5, d).toVar();
      slope.addAssign(falls(curls, p.xz, own, 1.2).mul(k.mul(0.6))); here.addAssign(own.mul(k.mul(0.7)));
    });
    const n = normalize(vec3(broad.xy.add(slope), 1).xzy).toVar();
    const v = dir.negate(), facing = dot(normalize(vec3(broad.xy.add(near.xy), 1).xzy), v), flat = max(v.y, 0.02);
    const edge = smoothstep(0, flat.mul(0.7).add(0.04), facing.abs()).toVar();
    // The sun is low, so its light runs along the tops: a head that looks to it is gold, the hollow behind it holds the sky.
    const lift = clamp(broad.z.div(13).mul(0.8).add(here.div(12).mul(1.4)).add(0.5), 0, 1).toVar();
    const lit = smoothstep(-0.36, 0.72, dot(n, sunDir)).mul(lift.mul(0.7).add(0.35)).min(1).toVar();
    const toward = max(dot(dir, sunDir), 0).toVar();
    const rgb = mix(pale(sky.shade as unknown as Vec3, 0.55).mul(lift.mul(0.75).add(1)), pale(sky.sunlit as unknown as Vec3, 0.4).mul(1.05), lit).toVar();
    rgb.assign(mix(rgb, pale(sky.sunlit as unknown as Vec3, 0.4), edge.oneMinus().mul(0.4)));
    rgb.addAssign((glow as unknown as Vec3).mul(pow(toward, 6).mul(edge.oneMinus().mul(0.9).add(0.12)).mul(lift)));
    // It opens round whoever walks at its shore, so that what lives in a dell is seen.
    const into = max(deep, 0).toVar(), down = into.mul(smoothstep(1, 40, d).mul(0.32).add(into.mul(0.022)));
    // Seen from beneath there is clear air behind it, and what one looks through is the fog below: thick where it lies high overhead, and by the eye no thicker than that on the ground (render/air.ts).
    // (As deep as what stands behind it, it was a white band across the trees before whoever stood a metre under its top.)
    const over = max(p.y.sub(cameraPosition.y), 0), up = over.mul(over.mul(0.2).min(1)).mul(0.22).add(max(d.sub(12), 0).mul(0.014)).mul(into.mul(0.5).min(1));
    const thick = float(1).sub(mix(exp(down.negate()), exp(up.negate()), smoothstep(under.mul(-0.03), under.oneMinus().mul(0.02).add(0.0005), dir.y)));
    // From beneath it is a roof that the light comes through, brightest where it is thin.
    rgb.assign(mix(rgb, pale(sky.shade.add(sky.sunlit.mul(0.45)) as unknown as Vec3, 0.35).mul(lift.oneMinus().mul(0.5).add(0.72)), under));
    // Its top is no floor but metres of thinning air: level with the eye it is a veil close by, or it lies between the trunks in white bars with ruled edges.
    const veil = mix(float(1), smoothstep(30, 260, d).mul(0.75).add(0.25).mul(edge.mul(0.6).add(0.4)), level).toVar();
    // It thins in holes and does not fade as one sheet.
    const whole = smoothstep(much.oneMinus().mul(1.2).sub(0.25), much.oneMinus().mul(1.2).add(0.1), lift);
    return vec4(throughAirNode(rgb, p, cameraPosition), thick.mul(veil).mul(edge.mul(0.4).add(0.6)).mul(whole).mul(smoothstep(0.8, 5, d)).mul(smoothstep(3300, 2500, d)).mul(clamp(much.mul(4), 0, 1)).mul(under.mul(0.12).oneMinus()));
  })();
  return m;
}

export class MistSea {
  mesh: THREE.Mesh;
  constructor(low = false) {
    this.mesh = new THREE.Mesh(low ? sheet(130, 150) : sheet(190, 240), look());
    this.mesh.name = 'mist-sea'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1.5; this.mesh.visible = false;
  }
  update(eye: THREE.Vector3, f: Pick<SkyFrame, 'sunDir' | 'glowColor' | 'glowStrength'>, share: number, delta: number) {
    const now = driveSea(share, eye.y);
    this.mesh.visible = now.much > 0.01;
    if (!this.mesh.visible) return;
    much.value = now.much; under.value = now.under; level.value = 1 - THREE.MathUtils.smoothstep(Math.abs(eye.y - now.top), 0.5, 5);
    this.mesh.position.set(eye.x, now.top, eye.z); eyeXZ.value.set(eye.x, eye.z);
    run.value.x -= WIND_DIR[0] * delta * 0.9; run.value.y -= WIND_DIR[1] * delta * 0.9; run.value.z = (run.value.z + delta * 0.0035) % 10;
    sunDir.value.set(f.sunDir[0], Math.max(f.sunDir[1], 0.06), f.sunDir[2]).normalize();
    glow.value.copy(f.glowColor).multiplyScalar(f.glowStrength);
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
