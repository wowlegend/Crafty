import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { makeSeededRandom } from '../game/seededRandom.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { getClimateSeed, surfaceBlockUnderfoot } from '../world/climate.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { underIce } from '../world/bayHere.ts';
import { byRock } from '../world/grottoHere.ts';
import { type Pod, type PodName, PODS, POD_SQUARE_M, podIn, roundX, roundZ } from '../world/pods.ts';
import { burstShape, createBurstMaterial, createPodMaterial, type Led, POD_STRIDE } from './podMaterial.ts';
import { podBody } from './seaBodies.ts';
import { wind } from './wind.ts';

interface Known { pod: Pod; all: ReturnType<typeof members> }
/** Pods of a kind drawn at once. */
const MOST = 3, REACH = 3, NAMES = ['dolphin', 'orca'] as const;
const _view = new THREE.Matrix4(), _frustum = new THREE.Frustum(), _round = new THREE.Sphere(), _at = new THREE.Vector3();

/** The animals of a kind and the water they break, `most` of them at once; `led` when they keep by a ship. */
export function kitOf(name: PodName, most = MOST * PODS[name].many, ...led: [now?: Led, was?: Led]) {
  const own = new THREE.InstancedInterleavedBuffer(new Float32Array(most * POD_STRIDE), POD_STRIDE), body = podBody(name === 'orca'), burst = burstShape();
  own.setUsage(THREE.StaticDrawUsage);
  const shape = (index: number[], floats: Record<string, [number[], number]>) => {
    const g = new THREE.InstancedBufferGeometry();
    for (const [key, [of, size]] of Object.entries(floats)) g.setAttribute(key, new THREE.Float32BufferAttribute(of, size));
    g.setIndex(index); g.instanceCount = 0;
    g.setAttribute('iHome', new THREE.InterleavedBufferAttribute(own, 4, 0)); g.setAttribute('iOwn', new THREE.InterleavedBufferAttribute(own, 4, 4));
    return g;
  };
  const corners = burst.p.filter((_, k) => k % 3 < 2).map((v) => v / 2 + 0.5);
  const beasts = new THREE.Mesh(shape(body.index, { position: [body.p, 3], normal: [body.n, 3], color: [body.c, 4] }), createPodMaterial(name, ...led));
  const bursts = new THREE.Mesh(shape(burst.index, { position: [burst.p, 3], normal: [burst.p.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3], uv: [corners, 2], drop: [burst.own, 4] }), createBurstMaterial(name, led[0]));
  beasts.receiveShadow = true; bursts.renderOrder = 1.2;
  for (const m of [beasts, bursts]) { m.frustumCulled = false; m.visible = false; m.name = 'pods'; }
  return { own, meshes: [beasts, bursts] as const, drop() { for (const m of [beasts, bursts]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } } };
}

/** The dolphins and orcas about the player. */
export function Pods() {
  const kits = useMemo(() => ({ dolphin: kitOf('dolphin'), orca: kitOf('orca') }), []);
  useEffect(() => () => { for (const k of Object.values(kits)) k.drop(); }, [kits]);
  const seen = useMemo(() => ({ seed: NaN as number | string, i: NaN, j: NaN, known: new Map<string, Known | null>(), due: 0, out: { dolphin: [] as Pod[], orca: [] as Pod[] }, rises: new Map<string, number>() }), []);

  useFrame(({ camera }) => {
    const { x, z } = camera.position, i0 = Math.round(x / POD_SQUARE_M - 0.5), j0 = Math.round(z / POD_SQUARE_M - 0.5), seed = getClimateSeed();
    if (seen.seed !== seed) { seen.known.clear(); seen.seed = seed; seen.i = NaN; }
    if (i0 !== seen.i || j0 !== seen.j) { seen.i = i0; seen.j = j0; seen.due = 0; }
    // One square a frame, from the middle out: a square of sea takes a tenth of a millisecond.
    const side = REACH * 2 + 1;
    if (seen.due < side * side) {
      const [di, dj] = ORDER[seen.due++]!, key = `${i0 + di} ${j0 + dj}`;
      if (!seen.known.has(key)) { const pod = podIn(i0 + di, j0 + dj, surfaceBlockUnderfoot); seen.known.set(key, pod && { pod, all: members(pod) }); }
      if (seen.due === side * side) for (const name of NAMES) stock(name);
    }
    _frustum.setFromProjectionMatrix(_view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    for (const name of NAMES) {
      const inView = seen.out[name].some((pod) => Math.hypot(pod.x - x, pod.z - z) < PODS[name].seen + pod.wide * 1.1 && _frustum.intersectsSphere(_round.set(_at.set(pod.x, SEA_LEVEL, pod.z), pod.wide * 1.1 + 12)));
      for (const m of kits[name].meshes) m.visible = inView;
    }
    listen(x, z);
  });

  /** Writes who is near. */
  function stock(name: PodName) {
    const { own, meshes } = kits[name], to = own.array as Float32Array, { many } = PODS[name];
    const near = ORDER.map(([di, dj]) => seen.known.get(`${seen.i + di} ${seen.j + dj}`)).filter((k) => k?.pod.name === name && !byRock(k.pod.x, k.pod.z, k.pod.wide * 1.1) && !underIce(k.pod.x, k.pod.z, k.pod.wide * 1.1)).slice(0, MOST) as Known[];
    seen.out[name] = near.map(({ pod }) => pod);
    near.forEach(({ pod, all }, p) => all.forEach((m, k) => to.set([pod.x, pod.z, pod.wide, pod.turn, m.behind, m.beside, m.dice, m.size], (p * many + k) * POD_STRIDE)));
    for (const m of meshes) (m.geometry as THREE.InstancedBufferGeometry).instanceCount = near.length * many;
    own.needsUpdate = true;
  }

  /** One hears them come down, near by. */
  function listen(x: number, z: number) {
    for (const [key, known] of seen.known) {
      if (!known || byRock(known.pod.x, known.pod.z, known.pod.wide * 1.1) || underIce(known.pod.x, known.pod.z, known.pod.wide * 1.1)) continue;
      const { pod, all } = known;
      if (Math.hypot(pod.x - x, pod.z - z) > pod.wide * 1.3 + 60) continue;
      const { mps, stride, air } = PODS[pod.name];
      all.forEach((m, k) => {
        const d = wind.time * mps - m.behind, rise = Math.floor(d / stride + m.dice * 7.31 - air), id = `${key} ${k}`, was = seen.rises.get(id);
        seen.rises.set(id, rise);
        if (was === undefined || was === rise) return;
        const s = d / pod.wide, at: [number, number, number] = [pod.x + roundX(s, pod.turn) * pod.wide, SEA_LEVEL, pod.z + roundZ(s, pod.turn) * pod.wide];
        if (Math.hypot(at[0] - x, at[2] - z) < 60) useGameStore.getState().playSpatialSound?.('splash', at, pod.name === 'orca' ? 0.55 : 0.95, 70);
      });
    }
  }
  return <>{Object.values(kits).flatMap((k) => k.meshes).map((m, k) => <primitive key={k} object={m} dispose={null} />)}</>;
}

/** The squares about one's own, nearest first. */
const ORDER = Array.from({ length: (REACH * 2 + 1) ** 2 }, (_, k) => [k % (REACH * 2 + 1) - REACH, Math.floor(k / (REACH * 2 + 1)) - REACH] as const).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

/** Who swims in a pod: how far behind the first and beside it, in metres. */
function members({ name, x, z }: Pod) {
  const r = makeSeededRandom(`pod ${x.toFixed(1)} ${z.toFixed(1)}`), { many, long } = PODS[name];
  return Array.from({ length: many }, (_, k) => ({ behind: k * long * 0.75 + r() * long * 0.6, beside: ((k % 3) - 1) * long * (0.7 + r() * 0.35), dice: r(), size: k === many - 1 ? 0.62 : 0.88 + r() * 0.24 }));
}
