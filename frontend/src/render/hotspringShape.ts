// hotspringShape.ts: a warm spring's stone and water as three has them, shaped once by a helper (hotspring.job.ts); and the spring nearest the player, as
// LandmarkModels.tsx finds it, for HotSprings.tsx.
import type * as THREE from 'three';
import { helper } from '../utils/helpers.ts';
import { untilItComes } from '../utils/askAgain.ts';
import type { Mark } from '../world/landmarkField.ts';
import { poolsAre } from '../world/hotspring.ts';
import type { SpringShapes } from './hotspring.job.ts';
import { geometryOf } from './hotspringLook.ts';

/** `into`: seconds into its round, held for a picture. */
export const springHere: { at: Mark | null; into?: number } = { at: null };

const shapes = () => new Promise<SpringShapes>((done) => {
  const here = () => { void untilItComes(() => import('./hotspring.job.ts')).then(({ shaped }) => done(shaped())); };
  if (typeof Worker === 'undefined') { here(); return; }
  const w = helper('hotspring');
  w.onmessage = ({ data }: MessageEvent<SpringShapes>) => { done(data); };
  w.onerror = here;
  w.postMessage(null);
});
let asked: Promise<Record<'near' | 'far' | 'solid' | 'water', THREE.BufferGeometry>> | null = null;
export const springShapes = () => asked ??= shapes().then(({ near, far, solid, water, pools }) => {
  poolsAre(pools);
  return { near: geometryOf(near), far: geometryOf(far), solid: geometryOf(solid), water: geometryOf(water) };
});
