// BladeLife.tsx: a rare weapon is alive in the hand: Emberbrand burns, Stormcaller crackles, cold falls from Everfrost, and so on for each that comes out of a
// crate as rare or better (LIVES). It hangs beside the weapon's model (HeldOutside.tsx, playerRender.tsx) and remembers where the blade has been, so
// that a swing drags its fire after it through the air (bladeLifeNode.ts).
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { worldNow } from '../game/worldClock.ts';
import { APART, KIND, PLACES, makeBladeLife } from './bladeLifeNode.ts';

type Rgb = readonly [number, number, number];
/** Some of what comes off it: how many, what, for how long (seconds), how fast it rises, how far off the blade it is born, how large and how bright, from the heart's colour to the
 *  edge's. `swung`: how many more a swing throws off, which stay in the air where the blade went. */
interface Some { n: number; kind: keyof typeof KIND; life: number; rise: number; wide: number; size: number; bright: number; hot: Rgb; cool: Rgb; swung?: number }

const FIRE = { hot: [2.3, 1.15, 0.28], cool: [1.35, 0.17, 0.012] } as const, COLD = { hot: [1.5, 2.2, 2.6], cool: [0.35, 0.8, 1.25] } as const, GOLD = { hot: [3.2, 2.5, 1.2], cool: [1.9, 0.95, 0.15] } as const;
/** By the weapon's slug (game/weapons.ts). */
export const LIVES: Readonly<Record<string, readonly Some[]>> = {
  emberbrand: [
    { n: 30, kind: 'flame', life: 0.5, rise: 0.55, wide: 0.03, size: 0.15, swung: 44, bright: 0.8, ...FIRE },
    { n: 9, kind: 'spark', life: 0.8, rise: 0.9, wide: 0.05, size: 0.028, bright: 1.5, ...FIRE },
  ],
  worldbreaker: [
    { n: 16, kind: 'flame', life: 0.55, rise: 0.5, wide: 0.16, size: 0.17, swung: 30, bright: 0.55, ...FIRE },
    { n: 14, kind: 'spark', life: 0.9, rise: 0.7, wide: 0.2, size: 0.03, bright: 1.6, ...FIRE },
  ],
  stormcaller: [
    { n: 12, kind: 'bolt', life: 0.16, rise: 0, wide: 0.05, size: 0.3, bright: 1.5, hot: [2.6, 2.9, 3.6], cool: [0.5, 0.85, 2.6] },
    { n: 8, kind: 'spark', life: 0.4, rise: 0.1, wide: 0.1, size: 0.035, bright: 1.3, hot: [2.6, 2.9, 3.6], cool: [0.5, 0.85, 2.6] },
  ],
  everfrost: [
    { n: 20, kind: 'mist', life: 0.95, rise: -0.3, wide: 0.06, size: 0.17, swung: 26, bright: 0.6, ...COLD },
    { n: 14, kind: 'spark', life: 0.8, rise: -0.12, wide: 0.16, size: 0.045, bright: 1.4, ...COLD },
  ],
  sunsplitter: [
    { n: 12, kind: 'mist', life: 0.8, rise: 0.12, wide: 0.05, size: 0.24, swung: 26, bright: 0.45, ...GOLD },
    { n: 18, kind: 'spark', life: 0.95, rise: 0.3, wide: 0.2, size: 0.045, bright: 1.5, ...GOLD },
  ],
  'galewing-knives': [
    { n: 12, kind: 'mist', life: 0.6, rise: 0.1, wide: 0.05, size: 0.13, swung: 22, bright: 0.5, hot: [1.5, 2.4, 2.1], cool: [0.35, 0.95, 0.75] },
    { n: 5, kind: 'spark', life: 0.6, rise: 0.2, wide: 0.1, size: 0.03, bright: 1.1, hot: [1.5, 2.4, 2.1], cool: [0.35, 0.95, 0.75] },
  ],
  tidepiercer: [
    { n: 9, kind: 'mist', life: 0.7, rise: -0.15, wide: 0.06, size: 0.12, swung: 20, bright: 0.45, hot: [1.1, 2.2, 2.5], cool: [0.1, 0.7, 1.05] },
    { n: 11, kind: 'spark', life: 0.55, rise: -1.3, wide: 0.05, size: 0.032, bright: 1.1, hot: [1.1, 2.2, 2.5], cool: [0.1, 0.7, 1.05] },
  ],
  gravecleaver: [
    { n: 22, kind: 'flame', life: 0.85, rise: 0.28, wide: 0.05, size: 0.15, swung: 36, bright: 0.5, hot: [1.5, 0.75, 2.5], cool: [0.38, 0.06, 1.05] },
    { n: 6, kind: 'spark', life: 0.9, rise: 0.35, wide: 0.12, size: 0.035, bright: 1.1, hot: [1.5, 0.75, 2.5], cool: [0.38, 0.06, 1.05] },
  ],
};

/** What the dark leaves on any weapon that has grown five, ten, fifteen and twenty stronger (game/plus.ts), in the colours that it gives the Hearth's fire at those steps. */
const ROSE = { hot: [2.6, 0.9, 1.35], cool: [1.25, 0.12, 0.38] } as const, VIOLET = { hot: [2.1, 1.1, 2.9], cool: [0.62, 0.1, 1.35] } as const, BLUE = { hot: [1.1, 2, 3.1], cool: [0.1, 0.5, 1.6] } as const, WHITE = { hot: [3, 2.9, 3.3], cool: [1.1, 1, 1.5] } as const;
const DEEP: readonly (readonly Some[])[] = [
  [],
  [{ n: 12, kind: 'spark', life: 0.9, rise: 0.4, wide: 0.09, size: 0.036, bright: 1.6, ...ROSE }, { n: 6, kind: 'flame', life: 0.55, rise: 0.3, wide: 0.03, size: 0.085, swung: 10, bright: 0.5, ...ROSE }],
  [{ n: 14, kind: 'spark', life: 0.95, rise: 0.45, wide: 0.12, size: 0.038, bright: 1.6, ...VIOLET }, { n: 8, kind: 'flame', life: 0.6, rise: 0.32, wide: 0.04, size: 0.1, swung: 16, bright: 0.5, ...VIOLET }],
  [{ n: 16, kind: 'spark', life: 1, rise: 0.5, wide: 0.15, size: 0.042, bright: 1.7, ...BLUE }, { n: 16, kind: 'flame', life: 0.65, rise: 0.38, wide: 0.05, size: 0.13, swung: 26, bright: 0.6, ...BLUE }],
  [{ n: 20, kind: 'spark', life: 1.1, rise: 0.55, wide: 0.19, size: 0.046, bright: 1.9, ...WHITE }, { n: 24, kind: 'flame', life: 0.7, rise: 0.42, wide: 0.06, size: 0.15, swung: 36, bright: 0.48, ...WHITE }],
];
const allOn = (slug: string, mark: number): readonly Some[] => [...(LIVES[slug] ?? []), ...(DEEP[mark] ?? [])];
/** Whether anything lives on it. */
export const lives = (slug: string | undefined, mark: number) => mark > 0 || (!!slug && Object.hasOwn(LIVES, slug));

/** How long what a swing throws off hangs in the air, seconds. */
const SWUNG_S = 0.36;
/** In the player's own hands everything is this much smaller: at arm's length a swing's fire would hide whom it hits. */
const IN_HAND = 0.38;
const quads = new Map<string, THREE.InstancedBufferGeometry>();
function quadsOf(slug: string, mark: number) {
  const key = `${slug} ${mark}`;
  let g = quads.get(key);
  if (g) return g;
  g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1), all = allOn(slug, mark).flatMap((s) => Array.from({ length: s.n + (s.swung ?? 0) }, (_, i) => (i < s.n ? { ...s, holds: s.kind === 'flame' && i % 2 ? 1 : 0 } : { ...s, holds: 2, life: SWUNG_S, size: s.size * 1.35, bright: s.bright * 0.7 })));
  g.index = quad.index;
  for (const k of ['position', 'uv', 'normal']) g.setAttribute(k, quad.getAttribute(k));
  const put = (name: string, size: number, of: (s: Some & { holds: number }, i: number) => readonly number[]) => g!.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from(all.flatMap((s, i) => [...of(s, i)])), size));
  put('aSeed', 4, (s, i) => [(i * 0.618034) % 1, s.life * (0.8 + 0.4 * ((i * 0.381966) % 1)), KIND[s.kind], s.holds]);
  put('aMove', 4, (s) => [s.rise, s.wide, s.size, s.bright]);
  put('aHot', 3, (s) => s.hot);
  put('aCool', 3, (s) => s.cool);
  g.instanceCount = all.length;
  quads.set(key, g);
  return g;
}

const KEPT = Math.ceil((PLACES * APART) / 0.012) + 2, FAR_M = 4;
interface Was { t: number; m: THREE.Matrix4; tip?: THREE.Vector3 }

/** On the weapon `slug`, that the dark has marked `mark` times, and whose edge runs from `edge[0]` to `edge[1]` in the model's own metres. `inHand`: in the player's own hands, which are a picture of their own before the
 *  eye (viewmodel.ts); what comes off the blade there still stays behind in the world as the head turns. */
export function BladeLife({ slug = '', mark = 0, edge, inHand = false }: { slug?: string | undefined; mark?: number; edge: readonly [number, number]; inHand?: boolean }) {
  const eye = useThree((s) => s.camera), life = useMemo(makeBladeLife, []), ref = useRef<THREE.Mesh>(null), [foot, point] = edge;
  useEffect(() => () => life.material.dispose(), [life]);
  useEffect(() => { life.foot.value = foot; life.point.value = point; life.scale.value = inHand ? IN_HAND : 1; }, [life, foot, point, inHand]);
  useEffect(() => {
    const mesh = ref.current!, t0 = worldNow(), been: Was[] = [], spare: Was[] = [], here = new THREE.Matrix4(), back = new THREE.Matrix4(), grip = new THREE.Vector3();
    const tipOf = (m: THREE.Matrix4, whole: boolean, out = new THREE.Vector3()) => (whole ? out.set(0, point, 0).applyMatrix4(m) : out.set(0, point, 0).applyMatrix4(m).sub(grip.setFromMatrixPosition(m)));
    let fanned = 0;
    const place = mesh.updateMatrixWorld;
    mesh.updateMatrixWorld = function (force) {
      place.call(mesh, force);
      const t = (worldNow() - t0) / 1000;
      if (inHand) here.multiplyMatrices(eye.matrixWorld, mesh.matrixWorld); else here.copy(mesh.matrixWorld);
      const last = been[0], jump = last && Math.abs(last.m.elements[12] - here.elements[12]) + Math.abs(last.m.elements[13] - here.elements[13]) + Math.abs(last.m.elements[14] - here.elements[14]) > FAR_M;
      if (jump || (last && t < last.t)) spare.push(...been.splice(0));
      if (been.length > 1 && t - been[1].t < 0.012) { been[0].t = t; been[0].m.copy(here); } else {
        const one = been.length > KEPT ? been.pop()! : spare.pop() ?? { t, m: new THREE.Matrix4() };
        one.t = t; one.m.copy(here);
        been.unshift(one);
      }
      // How fast it is swung, and not how fast whoever holds it runs or turns: the point about the fist, or before the eyes.
      const from = been[Math.min(3, been.length - 1)], s = t - from.t, dt = Math.min(0.1, Math.max(0, t - life.now.value));
      const tip = been[0].tip = tipOf(mesh.matrixWorld, inHand, been[0].tip), fast = s > 0.01 ? tip.distanceTo(from.tip!) / s : 0;
      fanned = Math.max(fanned * Math.exp(-dt * 7), Math.min(1, Math.max(0, (fast - 5) / 8)));
      life.swing.value = fanned;
      life.now.value = t;
      // Where it was every APART seconds back, between the two places kept on either side of then.
      let i = 0;
      life.places.forEach((out, k) => {
        const then = t - k * APART;
        while (i < been.length - 1 && been[i + 1].t > then) i++;
        const a = been[i], b = been[Math.min(i + 1, been.length - 1)], u = a.t > b.t ? Math.min(1, Math.max(0, (a.t - then) / (a.t - b.t))) : 0;
        for (let e = 0; e < 16; e++) out.elements[e] = a.m.elements[e] + (b.m.elements[e] - a.m.elements[e]) * u;
      });
    };
    mesh.onBeforeRender = (_r, _s, camera) => {
      life.view.value.copy(camera.matrixWorldInverse);
      if (inHand) life.view.value.multiply(back.copy(eye.matrixWorld).invert());
    };
    return () => { mesh.updateMatrixWorld = place; };
  }, [life, eye, inHand, point]);
  return <mesh ref={ref} name="blade-life" geometry={quadsOf(slug, mark)} material={life.material} frustumCulled={false} renderOrder={3} />;
}
