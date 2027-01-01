// The wave that never fell (world/standingWave.ts): found and shaped by a helper once in a world, one draw, seen from as far as the land is. The ship in its face is ship/CaughtShip.tsx. What of it is solid is
// StandingWaveGround, in the physics world.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { makeIceSings } from '../audio/iceSings.ts';
import { realDelta } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { helper, type Helper } from '../utils/helpers.ts';
import { getClimateSeed } from '../world/climate.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { underWave, WAVE_REACH, type Wave } from '../world/standingWave.ts';
import type { AskedWave, FoundWave } from '../world/standingWave.job.ts';
import { waveStands } from '../world/standingWaveHere.ts';
import { inStone, modelCollider } from '../world/structureColliders.ts';
import type { Tier } from './tierGovernor.ts';
import { waveIce } from './waveLook.ts';

/** Metres from its edge within which it is drawn whole, throws a shadow, and is solid. */
const WHOLE = { low: 110, med: 190, high: 280 } as const, CASTS = 130, SOLID = 50;
/** `old`: the world is from before there was one, and these are the blocks it was last looked through for. */
interface Stands { wave: Wave; old: boolean; seen: unknown; turn: number; near: THREE.BufferGeometry; far: THREE.BufferGeometry; solid: THREE.BufferGeometry }
let here: Stands | null = null;

/** Whether players built where it would stand before there was any: what they built stays as it is, and the wave away. Asked again when a friend's world has told what stands in it; since there is a wave nothing can be set down there (world/placeAtHit.ts). */
function builtIn(s: Stands) {
  const { worldBlocks } = useGameStore.getState();
  let within = 0;
  if (!s.old || s.seen === worldBlocks) return false;
  s.seen = worldBlocks;
  for (const [key, block] of worldBlocks) {
    if (block <= 0) continue;
    const [x, y, z] = key.split('_').map(Number) as [number, number, number];
    if (y > SEA_LEVEL - 2 && underWave(s.wave, x + 0.5, z + 0.5) && ++within > 2) return true;
  }
  return false;
}

export function StandingWave({ tier }: { tier: Tier }) {
  const mesh = useRef<THREE.Mesh>(null), ice = useMemo(() => waveIce(tier), [tier]), kit = useMemo(() => ({ seed: NaN, worker: null as Helper | null, asked: 0, sings: makeIceSings() }), []);
  const clear = () => { kit.worker?.terminate(); kit.worker = null; for (const g of here ? [here.near, here.far, here.solid] : []) g.dispose(); here = null; waveStands(null); if (mesh.current) mesh.current.visible = false; };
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
        if (of !== kit.seed || !wave || !shape) return;
        const near = new THREE.BufferGeometry(), far = new THREE.BufferGeometry(), solid = new THREE.BufferGeometry();
        for (const [name, numbers, size] of [['position', shape.position, 3], ['normal', shape.normal, 3], ['ice', shape.ice, 4]] as const) { const a = new THREE.BufferAttribute(numbers, size); near.setAttribute(name, a); far.setAttribute(name, a); if (name === 'position') solid.setAttribute(name, a); }
        for (const [g, index] of [[near, shape.index], [far, shape.far], [solid, shape.solid]] as const) { g.setIndex(new THREE.BufferAttribute(index, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 30, 0), WAVE_REACH); }
        const stands: Stands = { wave, old, seen: null, turn: Math.atan2(wave.fx, wave.fz), near, far, solid };
        if (builtIn(stands)) { for (const g of [near, far, solid]) g.dispose(); return; }
        here = stands; waveStands(wave);
      };
      kit.worker.postMessage({ seed: kit.seed } satisfies AskedWave);
    }
    if (here?.old && kit.asked++ % 60 === 0 && builtIn(here)) clear();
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
  useFrame(({ camera }) => {
    if (asked.current++ % 15) return;
    const s = here, d = s ? Math.hypot(camera.position.x - s.wave.x, camera.position.z - s.wave.z) - WAVE_REACH : Infinity;
    if (stood.current && (stood.current.of !== s || d > SOLID + 25)) open();
    if (!s || stood.current || d > SOLID) return;
    const at = [s.wave.x, SEA_LEVEL, s.wave.z] as [number, number, number];
    // Whoever a save put inside it walks out first. (By the middle of the body alone: on its steep back one's knees are against the ice.)
    if (![0, 0.9].some((down) => inStone(s.solid, at, s.turn, { x: camera.position.x, y: camera.position.y - down, z: camera.position.z }))) stood.current = { of: s, wall: modelCollider(world, rapier, s.solid, at, s.turn, 'hill') };
  });
  return null;
}
