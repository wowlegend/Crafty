// Wanderer.tsx: the giant that walks round the valley (world/wanderer.ts), in the scene: its stones (wanderer/look.ts), what grows on it, and its shadow.
import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useRapier } from '@react-three/rapier';
import { GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';
import { worldDelta } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import { giantStep } from '../audio/giantStep.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { shown } from '../utils/turns.ts';
import { works } from '../utils/works.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { LIMBS, SIZE, WALKS } from '../world/wanderer.ts';
import { attachWanderer, setLanding, stepWanderer, wanderer } from '../world/wandererHere.ts';
import { skyFrameRef } from './mood.ts';
import { foliageLayers, foliageTextures } from './trees/foliage.ts';
import type { Grown } from './trees/treeGeometry.ts';
import { TreeNodeMaterial } from './trees/treeNodeMaterial.ts';
import { makeCamp } from './wanderer/camp.ts';
import { makeWandererBody } from './wanderer/look.ts';
import type { WORKS } from './wanderer/makers.ts';
import { BONES } from './wanderer/sculpt.ts';
import { wandererAt, wandererHeads } from './wandererShade.ts';
import { blow } from './wind.ts';

const make = works<typeof WORKS>('wanderer', () => import('./wanderer/makers.ts'));
/** Its limbs are in the sun's maps for whoever is as near as this, metres. */
const CASTS = 170;

/** A foot has come down at `at`: heard across the valley; the grass bows away from it and dust rolls out, or the sea; and close by the ground shakes. */
const _to = new THREE.Vector3(), _at = new THREE.Vector3();
function lands(at: THREE.Vector3, camera: THREE.Camera) {
  const away = _to.subVectors(at, camera.position).length(), side = _to.applyQuaternion(camera.quaternion.clone().invert()).x / Math.max(1, away), water = at.y < SEA_LEVEL - 1;
  giantStep(away, side, water);
  if (away < 190) { if (water) GameMethods.scatter?.surge(at.x, SEA_LEVEL, at.z, 22); else GameMethods.scatter?.dust(at.x, at.y + 0.6, at.z, '#b9ab8c', 7, 18, 0.42, 7.5); }
  if (away < 110) blow(at.x, at.z, 32);
  if (away < 90) useGameStore.getState().triggerCameraShake(1.1 * (1 - away / 90));
}

/** A bone's garden as a mesh of the trees' own kind, that stands in the bone's space. */
function planted({ place, look, index }: Grown, material: THREE.Material) {
  const g = new THREE.InstancedBufferGeometry(), at = new THREE.InterleavedBuffer(place, 5), of = new THREE.InterleavedBuffer(look, 16);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(at, 3, 0)); g.setAttribute('uv', new THREE.InterleavedBufferAttribute(at, 2, 3));
  ['facing', 'tint', 'sway', 'skin'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(of, 4, i * 4, true)));
  for (const [name, own] of [['treeAt', [0, 0, 0, 1]], ['treeTurn', [1, 0, 0, 0]], ['treeLook', [0, 1, 0.37, 1]]] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from(own), 4));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.instanceCount = 1;
  const mesh = new THREE.Mesh(g, material);
  Object.assign(mesh, { name: 'wanderer-garden', frustumCulled: false, matrixAutoUpdate: false, receiveShadow: true });
  return mesh;
}

/** Its grass is drawn from this near, metres. */
const GRASS_M = 75;
/** And it is whole from this near. */
const WHOLE_M = 230;
/** From here on a stone of it is a few points wide, and a quarter of its triangles draw the same giant. */
const DISTANT_M = { low: 400, med: 560, high: 800 } as const;

async function loadWanderer(tier: keyof typeof DISTANT_M) {
  const small = tier === 'low', [stones, grows, distant, layers] = await Promise.all([make('small stones', true), make('small garden', true), make('distant stones', true), foliageLayers()]);
  const leaves = new TreeNodeMaterial(foliageTextures(layers, tier)), camp = makeCamp(), group = new THREE.Group(), ball = new THREE.Sphere(new THREE.Vector3(), 62 * SIZE), frustum = new THREE.Frustum(), seen = new THREE.Matrix4(), { gait } = wanderer;
  const body = makeWandererBody(stones), dressed = (skin: typeof body.first, green: typeof grows) => {
    const gardens = (['chest', 'pelvis', 'head'] as const).map((bone) => ({ mesh: planted(green[bone], leaves), bone: BONES.indexOf(bone) }));
    group.add(...gardens.map(({ mesh }) => mesh));
    return { skin, gardens };
  };
  setLanding(stones);
  leaves.name = 'wanderer garden';
  group.name = 'the-wanderer'; group.visible = false;
  group.add(body.mesh, camp.group);
  // Far off, where it is most of the time, and on a phone it is made of half the stones and a third of the leaves. The whole of it is made once one comes near.
  const afar = dressed(body.first, grows), both = [afar], faint = body.skin(distant);
  let close: typeof afar | null = null, sent = small, gone = false;
  const fill = async () => {
    const [rock, green] = await Promise.all([make('stones', true), make('garden', true)]);
    if (gone) return;
    close = dressed(body.skin(rock), green); both.push(close); setLanding(rock);
  };
  // Its turf has grass and flowers for whoever is up there, made once one comes near. A phone keeps the painted one.
  let grass: typeof afar.gardens = [], asked = small;
  const grow = async () => {
    const made = await make('turf', true);
    if (!gone) grass = (['chest', 'pelvis'] as const).map((bone) => { const mesh = planted(made[bone], leaves); group.add(mesh); return { mesh, bone: BONES.indexOf(bone) }; });
  };
  const down = LIMBS.map(() => 0);
  let walk: typeof wanderer.walk = null, fresh = true, lay = 0;
  return {
    group,
    step(now: number, delta: number, camera: THREE.Camera) {
      stepWanderer(now, delta);
      const { out, clock } = wanderer;
      if (walk !== wanderer.walk) { walk = wanderer.walk; fresh = true; }
      if (!walk) { group.visible = false; wandererAt.value.w = 0; return; }
      body.now.forEach((m, i) => { body.was[i]!.copy(m); });
      gait.bones.forEach((m, i) => { body.now[i]!.copy(m); if (fresh) body.was[i]!.copy(m); });
      gait.down.forEach(({ since, at }, i) => { if (since < down[i]! && !fresh && !out && delta > 0) lands(at, camera); down[i] = since; });
      // It lets itself down with a groan, and the ground hears it get up.
      const { lies, wakes } = gait.doing;
      if (!fresh && !out && delta > 0 && ((lay < 0.9 && lies >= 0.9) || (lay >= 1 && lies < 1))) lands(_at.set(gait.chest.x, gait.chest.y - 16 * SIZE, gait.chest.z), camera);
      lay = lies; fresh = false;
      ball.center.copy(gait.chest); ball.center.y -= 6 * SIZE;
      const off = camera.position.distanceTo(gait.chest), near = off < CASTS;
      if (off < WHOLE_M && !sent) { sent = true; void fill(); }
      group.visible = !out && (near || frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth).intersectsSphere(ball));
      wandererAt.value.set(gait.chest.x, gait.chest.y - SIZE, gait.chest.z, out ? 0 : 1).addScaledVector(new THREE.Vector4(Math.sin(gait.heads), 0, Math.cos(gait.heads), 0), -9 * SIZE);
      wandererHeads.value.set(Math.sin(gait.heads), Math.cos(gait.heads));
      if (!group.visible) return;
      const shows = close && off < WHOLE_M ? close : afar;
      body.wear(off > DISTANT_M[tier] ? faint : shows.skin);
      for (const one of both) for (const { mesh } of one.gardens) mesh.visible = one === shows;
      body.mesh.castShadow = near;
      const pace = (walk.long / WALKS) * GAME_UNITS_PER_SECOND;
      // As it wakes the light runs up through all of it at once.
      const woke = wakes >= 0 ? wakes / GAME_UNITS_PER_SECOND : 99;
      body.fell.value.fromArray(LIMBS.map((_, i) => Math.min(woke, gait.down[i]!.since / pace)));
      body.sleeps.value = lies;
      body.dark.value = 1 - THREE.MathUtils.smoothstep(skyFrameRef.current.daylight, 0.08, 0.55);
      camp.dark.value = body.dark.value; camp.step();
      body.time.value = (clock / GAME_UNITS_PER_SECOND) % 3600;
      const upClose = off < GRASS_M;
      if (upClose && !asked) { asked = true; void grow(); }
      for (const { mesh } of grass) mesh.visible = upClose;
      for (const { mesh, bone } of [...shows.gardens, ...grass]) { mesh.matrix.copy(gait.bones[bone]!); mesh.matrixWorldNeedsUpdate = true; }
    },
    dispose() { gone = true; wandererAt.value.w = 0; body.dispose(); camp.dispose(); leaves.dispose(); for (const { mesh } of [...both.flatMap((one) => one.gardens), ...grass]) mesh.geometry.dispose(); },
  };
}

/** It comes once the first picture of the world is there. */
export function Wanderer() {
  const [it, setIt] = useState<Awaited<ReturnType<typeof loadWanderer>> | null>(null);
  useEffect(() => {
    let gone = false, mine: typeof it = null;
    shown().then(() => loadWanderer(useGameStore.getState().qualityTier)).then((w) => { if (gone) w.dispose(); else { mine = w; setIt(w); } }, (error) => { console.warn('The Wanderer stays away:', error); });
    return () => { gone = true; mine?.dispose(); };
  }, []);
  useFrame(({ camera, clock }, delta) => it?.step(clock.elapsedTime, worldDelta(delta), camera));
  return it && <primitive object={it.group} />;
}

/** How near it is before its back is made ground, metres. */
const GROUND_M = 320;
/** What of it bears a foot (world/wandererHere.ts), where there is physics. */
export function WandererGround() {
  const { world, rapier } = useRapier(), held = useRef<{ body: ReturnType<typeof attachWanderer>; asked: boolean } | null>(null);
  useEffect(() => { const h = held.current = { body: attachWanderer(world as never, rapier as never), asked: false }; return () => { h.body.remove(); held.current = null; }; }, [world, rapier]);
  useFrame(({ camera }) => {
    const h = held.current;
    if (!h || h.asked || wanderer.out || camera.position.distanceTo(wanderer.gait.chest) > GROUND_M) return;
    h.asked = true;
    void make(useGameStore.getState().qualityTier === 'low' ? 'small solid' : 'solid', true).then((solid) => { if (held.current === h) h.body.shape(solid); });
  });
  return null;
}
