// The springs of the broken mountain. Its crown hangs over it in pieces (crown.ts) and the water still runs in them: from the lip of each a white
// veil falls into the break and on down the mountain's face, so slow for its height that one can see how far off it is. A piece that comes home
// shuts its spring. The greatest keeps running, and is the river of the whole mountain at the end.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { abs, acos, attribute, clamp, dot, exp, float, length, max, mix, mrt, normalize, positionLocal, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { fromAfarNode } from '../render/heightFogNode.ts';
import { skyInDark } from '../render/theDark.ts';
import { skyFrameRef } from '../render/mood.ts';
import type { Float, Vec3 } from '../types/nodes.ts';
import { cloths } from './farLandMaps.ts';
import { CROWN, hangs, toward } from './crown.ts';

/** `piece` whose spring it is, from which corner of the break (crown.json) it leaves, the foot of its last fall in degrees `[bearing, height]`, how wide it is
 *  at the lip and at the foot, where the wind has it, degrees, and whether it runs on when its piece is home. */
const FALLS: readonly { piece: number; from: number; foot: readonly [number, number]; wide: readonly [number, number]; stays?: true }[] = [
  { piece: 4, from: 9, foot: [346.0, 4.2], wide: [0.46, 3.6], stays: true },
  { piece: 2, from: 5, foot: [339.2, 6.0], wide: [0.3, 2.4] },
  { piece: 3, from: 11, foot: [349.4, 5.4], wide: [0.32, 2.5] },
  { piece: 1, from: 13, foot: [352.4, 6.2], wide: [0.21, 1.7] },
  { piece: 0, from: 1, foot: [334.8, 7.0], wide: [0.2, 1.6] },
];
const ROWS = 26, ACROSS = 8;

/** All of them as one shape on a sphere `away` round the eye; its attributes are crownShape's, and `fall`: its own time, half its width there in degrees, whether it stays, and 1 on
 *  the cloud of mist that stands at its foot, whose `uv` goes from -1 to 1 both ways. */
export function fallsShape(away: number): THREE.BufferGeometry {
  const place: number[] = [], apart: number[] = [], piece: number[] = [], fall: number[] = [], way: number[] = [], at: number[] = [], index: number[] = [];
  FALLS.forEach(({ piece: k, from, foot, wide, stays }, f) => {
    const lip = CROWN.cut[from] as [number, number], hung = hangs(k, lip), first = place.length / 3;
    for (let j = 0; j <= ROWS; j++) {
      // It opens as air gets into it: hardly for the first third, then more and more.
      const v = j / ROWS, half = (wide[0] + (wide[1] - wide[0]) * v ** 1.35) / 2;
      const on = (top: readonly number[]) => [top[0]! + (foot[0] - top[0]!) * v ** 1.6, top[1]! + (foot[1] - top[1]!) * v] as const;
      const [hb, he] = on(lip), [ab, ae] = on(hung);
      for (let i = 0; i <= ACROSS; i++) {
        const u = (i / ACROSS) * 2 - 1;
        place.push(...toward([hb + u * half, he], away)); apart.push(...toward([ab + u * half, ae], away));
        piece.push((k + 1) / 6, k * 2.1, Math.max(0, 1 - v * 6)); fall.push(f * 0.37, half, stays ? 1 : 0, 0); at.push(u, v * (hung[1]! - foot[1])); way.push(v);
        if (i < ACROSS && j < ROWS) { const a = first + j * (ACROSS + 1) + i, b = a + ACROSS + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
      }
    }
    const last = place.length / 3, r = wide[1] * 1.5;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const p = [foot[0] + x * r, foot[1] + 0.3 * r + y * r * 0.6] as const;
      place.push(...toward(p, away)); apart.push(...toward(p, away)); piece.push((k + 1) / 6, 0, 0); fall.push(f * 0.37, r, stays ? 1 : 0, 1); at.push(x, y); way.push(0);
    }
    index.push(last, last + 1, last + 2, last, last + 2, last + 3);
  });
  const g = new THREE.BufferGeometry();
  for (const [name, a, size] of [['position', place, 3], ['apart', apart, 3], ['piece', piece, 3], ['fall', fall, 4], ['way', way, 1], ['uv', at, 2]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(a, size));
  g.setIndex(index);
  return g;
}

/** Degrees round the point across from the sun where the second bow stands, the fainter one with its colours the other way about. The first never reaches the
 *  mountain; this one goes over the veils in the first hours of the day, which is when a new world opens. */
const BOW = 51.6, BOW_WIDE = 2;
const bow = uniform(0), sun = uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, n) => {
  const { sunDir, storm } = skyFrameRef.current;
  n.value.fromArray(sunDir);
  bow.value = THREE.MathUtils.smoothstep(sunDir[1]!, 0.03, 0.16) * (1 - storm);
});

/** `rays` and `dome` the light of the hour, `loose` 1 while a piece hangs, `place` where the crown has a point, `gold` how bright the mountain's cracks are, `here` how far the range has come in. */
export function fallsMaterial({ rays, dome, time, loose, place, gold, here, low }: { rays: Vec3; dome: Vec3; time: Float; loose: Float; place: Node<'vec3'>; gold: Float; here: Float; low: Float }) {
  const own = varying(attribute<'vec4'>('fall', 'vec4')), way = varying(attribute<'float'>('way', 'float')), at = uv(), down = at.y, mist = own.w;
  // Threads of water that comes down in pulses, each a bright head with a long tail: a slow great sheet of them and a quicker small one. Their size is the sky's, not the
  // veil's, so a veil that opens has more of them, with air between.
  const across = at.x.mul(own.y), sheet = (wide: number, long: number, speed: number, slip: number) => texture(cloths.cloth, vec2(across.mul(wide).add(own.x).add(slip), down.mul(long).sub(time.mul(speed)).add(own.x.mul(7))));
  const a = sheet(0.21, 0.042, 0.0125, 0), b = sheet(0.52, 0.12, 0.041, 0.4), threads = a.r.mul(0.56).add(b.a.mul(0.44)).toVar();
  // It leaves the lip in one white rope, opens, tears, and is all air before it comes to the ground.
  const open = smoothstep(0.08, 0.8, way), side = abs(at.x), body = smoothstep(1, mix(float(0.3), float(0.5), open), side.add(threads.sub(0.46).mul(mix(float(0.6), float(2.6), open))));
  const veil = mix(float(1), smoothstep(0.38, 0.6, threads), open), water = body.mul(veil).mul(smoothstep(0, 0.12, down)).mul(mix(float(1), float(0.62), way)).mul(smoothstep(1, 0.7, way));
  const puff = texture(cloths.cloth, vec2(at.x.mul(0.2).add(own.x).sub(time.mul(0.004)), down.mul(0.15).sub(time.mul(0.006)))), cloud = exp(dot(at, at).mul(-3)).sub(0.05).max(0).mul(smoothstep(0.34, 0.66, puff.r.mul(0.6).add(puff.a.mul(0.4)))).mul(0.42);
  const thin = mix(water, cloud, mist), dir = normalize(varying(positionLocal));
  const t = acos(clamp(dot(dir, (sun as unknown as Vec3).negate()), -1, 1)).mul(180 / Math.PI).sub(BOW).div(BOW_WIDE).toVar(), hump = (mid: number) => { const d = t.sub(mid).div(0.42); return exp(d.mul(d).negate()); };
  // Water in the air is white: it takes the sun from any side and a good deal of the sky. By its lip the mountain's gold is in it.
  const light = rays.mul(threads.mul(0.5).add(0.62)).add(dome.mul(1.15)).add(vec3(1, 0.56, 0.12).mul(gold).mul(smoothstep(0.2, 0, way)).mul(mist.oneMinus()).mul(0.35))
    .add(vec3(hump(-0.7), hump(0), hump(0.7)).mul(rays).mul(bow as unknown as Float).mul(max(open, mist)).mul(0.9));
  const seen = fromAfarNode(light, dir, float(0.8), low);
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  // The wind has it: two slow swings that run down it, wider the farther it has fallen.
  const loft = attribute<'float'>('way', 'float'), beat = attribute<'vec4'>('fall', 'vec4').x.mul(17), reach = attribute<'vec4'>('fall', 'vec4').y;
  const swing = sin(time.mul(0.33).sub(loft.mul(3.1)).add(beat)).mul(0.6).add(sin(time.mul(0.79).sub(loft.mul(7.3)).add(beat.mul(1.9))).mul(0.25)).mul(loft.pow(1.5)).mul(reach).mul(0.55 * Math.PI / 180);
  const aside = normalize(vec3(place.z.negate(), 0, place.x));
  m.positionNode = place.add(aside.mul(length(place)).mul(swing));
  m.colorNode = vec4(skyInDark(seen.rgb, dir), seen.a.mul(thin).mul(max(varying(loose), own.z)).mul(here));
  m.mrtNode = mrt({ velocity: vec4(0) });
  m.name = 'crown falls';
  return m;
}
