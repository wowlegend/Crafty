// The springs of the broken mountain. Its crown hangs over it in pieces (crown.ts) and the water still runs in them: from the lip of each a white
// veil falls into the break and on down the mountain's face, so slow for its height that one can see how far off it is. A piece that comes home
// shuts its spring. The greatest keeps running, and is the river of the whole mountain at the end.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { abs, attribute, dot, exp, float, max, mix, mrt, normalize, positionLocal, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { fromAfarNode } from '../render/heightFogNode.ts';
import type { Float, Vec3 } from '../types/nodes.ts';
import { cloths } from './farLandMaps.ts';
import { CROWN, hangs, toward } from './crown.ts';

/** `piece` whose spring it is, from which corner of the break (crown.json) it leaves, the foot of its last fall in degrees `[bearing, height]`, how wide it is
 *  at the top and the foot, degrees, and whether it runs on when its piece is home. */
const FALLS: readonly { piece: number; from: number; foot: readonly [number, number]; wide: readonly [number, number]; stays?: true }[] = [
  { piece: 4, from: 9, foot: [346.2, 4.4], wide: [0.34, 0.62], stays: true },
  { piece: 2, from: 5, foot: [338.9, 6.2], wide: [0.2, 0.36] },
  { piece: 3, from: 11, foot: [349.6, 5.6], wide: [0.22, 0.4] },
  { piece: 1, from: 13, foot: [352.6, 6.4], wide: [0.14, 0.26] },
  { piece: 0, from: 1, foot: [334.6, 7.2], wide: [0.13, 0.24] },
];
/** Where on its way a fall strikes a ledge, throws up spray and goes on a little to one side: shares of the way, and how far aside, degrees. */
const LEDGES = [[0.36, 0.22], [0.66, -0.3], [0.86, 0.16]] as const;
const ROWS = 30, ACROSS = 4;

/** All of them as one shape on a sphere `away` round the eye; its attributes are crownShape's, and `fall`: its own time, 1 where it strikes, whether it stays, and 1 on
 *  the cloud of spray that stands at its foot, whose `uv` goes from -1 to 1 both ways. */
export function fallsShape(away: number): THREE.BufferGeometry {
  const place: number[] = [], apart: number[] = [], piece: number[] = [], fall: number[] = [], way: number[] = [], at: number[] = [], index: number[] = [];
  FALLS.forEach(({ piece: k, from, foot, wide, stays }, f) => {
    const lip = CROWN.cut[from] as [number, number], hung = hangs(k, lip), first = place.length / 3;
    for (let j = 0; j <= ROWS; j++) {
      const v = j / ROWS;
      let aside = 0, strikes = 0;
      for (const [ledge, far] of LEDGES) { const past = v - ledge; aside += far * (f % 2 ? -1 : 1) * THREE.MathUtils.smoothstep(past, -0.015, 0.05); strikes = Math.max(strikes, 1 - Math.min(1, Math.abs(past - 0.012) / 0.045)); }
      const end = THREE.MathUtils.smoothstep(v, 0.9, 1), half = (wide[0] + (wide[1] - wide[0]) * v) * (1 + strikes * 0.5 + end * 0.7) / 2;
      const on = (top: readonly number[]) => [top[0]! + (foot[0] - top[0]!) * v ** 1.3 + aside, top[1]! + (foot[1] - top[1]!) * v] as const;
      const [hb, he] = on(lip), [ab, ae] = on(hung);
      for (let i = 0; i <= ACROSS; i++) {
        const u = (i / ACROSS) * 2 - 1;
        place.push(...toward([hb + u * half, he], away)); apart.push(...toward([ab + u * half, ae], away));
        piece.push((k + 1) / 6, k * 2.1, Math.max(0, 1 - v * 6)); fall.push(f * 0.37, strikes, stays ? 1 : 0, 0); at.push(u, v * (hung[1]! - foot[1])); way.push(v);
        if (i < ACROSS && j < ROWS) { const a = first + j * (ACROSS + 1) + i, b = a + ACROSS + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
      }
    }
    const last = place.length / 3, aside = LEDGES.reduce((s, [, far]) => s + far, 0) * (f % 2 ? -1 : 1), r = wide[1] * 2.6;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const p = [foot[0] + aside + x * r, foot[1] + 0.1 * r + y * r * 0.62] as const;
      place.push(...toward(p, away)); apart.push(...toward(p, away)); piece.push((k + 1) / 6, 0, 0); fall.push(f * 0.37, 1, stays ? 1 : 0, 1); at.push(x, y); way.push(0);
    }
    index.push(last, last + 1, last + 2, last, last + 2, last + 3);
  });
  const g = new THREE.BufferGeometry();
  for (const [name, a, size] of [['position', place, 3], ['apart', apart, 3], ['piece', piece, 3], ['fall', fall, 4], ['way', way, 1], ['uv', at, 2]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(a, size));
  g.setIndex(index);
  return g;
}

/** `rays` and `dome` the light of the hour, `loose` 1 while a piece hangs, `place` where the crown has a point, `gold` how bright the mountain's cracks are, `here` how far the range has come in. */
export function fallsMaterial({ rays, dome, time, loose, place, gold, here, low }: { rays: Vec3; dome: Vec3; time: Float; loose: Float; place: Node<'vec3'>; gold: Float; here: Float; low: Float }) {
  const own = varying(attribute<'vec4'>('fall', 'vec4')), way = varying(attribute<'float'>('way', 'float')), at = uv(), u = at.x, down = at.y;
  // Threads of water, drawn out long: two sheets of them, one a little faster, so none ever stands still beside its neighbour.
  const sheet = (across: number, along: number, speed: number, slip: number) => texture(cloths.cloth, vec2(u.mul(across).add(own.x).add(slip), down.mul(along).sub(time.mul(speed)).add(own.x.mul(7))));
  const a = sheet(0.09, 0.05, 0.021, 0), b = sheet(0.21, 0.13, 0.064, 0.4), threads = a.r.mul(0.6).add(b.a.mul(0.4)).toVar();
  const strikes = own.y, spray = strikes.mul(a.a.mul(0.7).add(0.65));
  // It leaves the lip in one sheet, tears on the way down, and is half air at its foot.
  const torn = way.mul(0.75).add(0.35), body = smoothstep(1, 0.3, abs(u).add(threads.sub(0.42).mul(torn).mul(2.4))), veil = mix(float(1), smoothstep(0.36, 0.6, threads), torn.mul(0.8));
  const water = body.mul(mix(veil, spray, strikes.mul(0.6))).mul(smoothstep(0, 0.12, down)).mul(smoothstep(1, 0.86, way));
  // The spray stands and leans; it is thickest where the water comes down.
  const puff = texture(cloths.cloth, vec2(u.mul(0.16).add(own.x).sub(time.mul(0.004)), down.mul(0.13).sub(time.mul(0.007)))), mist = exp(dot(at, at).mul(-3.2)).sub(0.04).max(0).mul(smoothstep(0.3, 0.62, puff.r.mul(0.6).add(puff.a.mul(0.4)))).mul(0.62);
  const thin = mix(water, mist, own.w);
  // Water in the air is white: it takes the sun from any side and a good deal of the sky. By its lip the mountain's gold is in it.
  const light = rays.mul(threads.mul(0.5).add(0.62)).add(dome.mul(1.15)).add(vec3(1, 0.56, 0.12).mul(gold).mul(smoothstep(0.2, 0, way)).mul(own.w.oneMinus()).mul(0.35));
  const seen = fromAfarNode(light, normalize(varying(positionLocal)), float(0.8), low);
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  m.positionNode = place;
  m.colorNode = vec4(seen.rgb, seen.a.mul(thin).mul(max(varying(loose), own.z)).mul(here));
  m.mrtNode = mrt({ velocity: vec4(0) });
  m.name = 'crown falls';
  return m;
}
