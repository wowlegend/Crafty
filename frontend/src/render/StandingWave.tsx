// The wave that never fell (world/standingWave.ts): found and shaped by a helper once in a world, one draw, seen from as far as the land is. The ship in its face is ship/CaughtShip.tsx. What of it is solid is
// StandingWaveGround, in the physics world.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { makeIceSings } from '../audio/iceSings.ts';
import { realDelta } from '../game/worldClock.ts';
import { me } from '../net/players.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { helper, type Helper } from '../utils/helpers.ts';
import { getClimateSeed, surfaceBlockAt } from '../world/climate.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { knowShape, WAVE_REACH, type Wave } from '../world/standingWave.ts';
import type { AskedWave, FoundWave } from '../world/standingWave.job.ts';
import { iceHolds, waveStands } from '../world/standingWaveHere.ts';
import { inStone, modelCollider } from '../world/structureColliders.ts';
import type { Tier } from './tierGovernor.ts';
import { waveIce } from './waveLook.ts';

/** Metres from its edge within which it is drawn whole, throws a shadow, and is solid. */
const WHOLE = { low: 110, med: 190, high: 280 } as const, CASTS = 130, SOLID = 50;
/** `old`: the world is from before there was one. */
interface Stands { wave: Wave; old: boolean; turn: number; near: THREE.BufferGeometry; far: THREE.BufferGeometry; solid: THREE.BufferGeometry }
/** The one that has a place in this world, and the same where it does stand there. */
let found: Stands | null = null, here: Stands | null = null;

/** Whether players built or dug where its ice would be before there was any, down to the bed: a chest is enough, or three of whatever it is. What is gone from over the ground was a tree. */
function builtIn(w: Wave) {
  const { worldBlocks, chests } = useGameStore.getState();
  let within = 0;
  for (const [key, block] of worldBlocks) {
    const [x, y, z] = key.split('_').map(Number) as [number, number, number];
    if (iceHolds(w, x, y, z) && (block > 0 || y <= surfaceBlockAt(x, z).surfaceY) && (++within > 2 || chests.has(key))) return true;
  }
  return false;
}
/** What `found` was last looked through for: the blocks, how many chests, and the world they are in, which may be a friend's that is of the same seed. */
let looked: { blocks: unknown; chests: number; world: number } | null = null;
/** It stands, unless what players made is in its place: that stays as it is, and the wave away. Asked again when a friend's world has told more of what is in it; of their own nothing comes
 *  to be there once it stands (world/placeAtHit.ts, mineAtHit.ts). */
function stand() {
  const { worldBlocks: blocks, chests: { size: chests }, worldLoadedAt: world } = useGameStore.getState();
  if (!found || (looked?.blocks === blocks && looked.chests === chests && looked.world === world)) return;
  // While somebody takes down what they have there it does not come over them.
  const may = here !== null || looked?.world !== world;
  looked = { blocks, chests, world };
  here = may && !(found.old && builtIn(found.wave)) ? found : null;
  waveStands(here && here.wave, true);
}

export function StandingWave({ tier }: { tier: Tier }) {
  const mesh = useRef<THREE.Mesh>(null), ice = useMemo(() => waveIce(tier), [tier]), kit = useMemo(() => ({ seed: NaN, worker: null as Helper | null, asked: 0, sings: makeIceSings() }), []);
  const clear = () => { kit.worker?.terminate(); kit.worker = null; for (const g of found ? [found.near, found.far, found.solid] : []) g.dispose(); found = here = looked = null; waveStands(null); if (mesh.current) mesh.current.visible = false; };
  useEffect(() => () => { clear(); kit.seed = NaN; }, [kit]);
  useEffect(() => () => ice.dispose(), [ice]);

  useFrame(({ camera }, delta) => {
    const m = mesh.current, seed = getClimateSeed();
    if (!m || seed == null) return;
    if (kit.seed !== +seed) {
      clear(); kit.seed = +seed;
      if (typeof Worker === 'undefined') return;
      kit.worker = helper('wave');
      kit.worker.onmessage = ({ data: { seed: of, wave, shape, old } }: MessageEvent<FoundWave>) => {
        kit.worker?.terminate(); kit.worker = null;
        if (of !== kit.seed) return;
        if (!wave || !shape) { waveStands(null, true); return; }
        const near = new THREE.BufferGeometry(), far = new THREE.BufferGeometry(), solid = new THREE.BufferGeometry();
        for (const [name, numbers, size] of [['position', shape.position, 3], ['normal', shape.normal, 3], ['ice', shape.ice, 4]] as const) { const a = new THREE.BufferAttribute(numbers, size); near.setAttribute(name, a); far.setAttribute(name, a); if (name === 'position') solid.setAttribute(name, a); }
        for (const [g, index] of [[near, shape.index], [far, shape.far], [solid, shape.solid]] as const) { g.setIndex(new THREE.BufferAttribute(index, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 30, 0), WAVE_REACH); }
        knowShape(shape);
        found = { wave, old, turn: Math.atan2(wave.fx, wave.fz), near, far, solid };
        stand();
      };
      kit.worker.postMessage({ seed: kit.seed } satisfies AskedWave);
    }
    if (kit.asked++ % 60 === 0) stand();
    m.visible = here !== null;
    if (!here) return;
    const d = Math.hypot(camera.position.x - here.wave.x, camera.position.z - here.wave.z) - WAVE_REACH;
    m.position.set(here.wave.x, SEA_LEVEL, here.wave.z); m.rotation.y = here.turn;
    m.geometry = d < WHOLE[tier] ? here.near : here.far;
    m.castShadow = d < CASTS;
    const e = camera.matrixWorld.elements, dx = here.wave.x - camera.position.x, dz = here.wave.z - camera.position.z;
    kit.sings(realDelta(delta), Math.max(0, d + WAVE_REACH / 2), (dx * e[0]! + dz * e[2]!) / Math.max(20, Math.hypot(dx, dz)));
  });
  return <mesh ref={mesh} name="standing-wave" material={ice} visible={false} receiveShadow />;
}

/** What of it is solid, near the hero. */
export function StandingWaveGround() {
  const { world, rapier } = useRapier(), stood = useRef<{ of: Stands; wall: ReturnType<typeof modelCollider> } | null>(null), asked = useRef(0);
  const open = () => { const it = stood.current; if (it && world.getCollider(it.wall.handle)) world.removeCollider(it.wall, false); stood.current = null; };
  useEffect(() => open, [world]);
  useFrame(() => {
    if (asked.current++ % 15) return;
    const s = here, eye = me(), d = s ? Math.hypot(eye.x - s.wave.x, eye.z - s.wave.z) - WAVE_REACH : Infinity;
    if (stood.current && (stood.current.of !== s || d > SOLID + 25)) open();
    if (!s || stood.current || d > SOLID) return;
    const at = [s.wave.x, SEA_LEVEL, s.wave.z] as [number, number, number];
    // Whoever a save put inside it walks out first, be it no deeper than their shins. (By the middle of the body alone: on its steep back one's knees are against the ice.)
    if (![0, 0.9, 1.5].some((down) => inStone(s.solid, at, s.turn, { x: eye.x, y: eye.y - down, z: eye.z }))) stood.current = { of: s, wall: modelCollider(world, rapier, s.solid, at, s.turn, 'hill') };
  });
  return null;
}
