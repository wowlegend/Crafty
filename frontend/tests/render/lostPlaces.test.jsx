// @vitest-environment jsdom
// Whoever is without a line for a minute as a landmark first comes into sight still gets it: a shrine is where the player is led to.
import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/rapier', () => ({ useRapier: () => ({ world: { getCollider: () => null, createCollider: () => ({ handle: 1 }), removeCollider() {} }, rapier: {} }) }));
vi.mock('../../src/world/structureColliders.ts', () => ({ modelCollider: () => ({ handle: 1 }), bodyInStone: () => false }));
const line = vi.hoisted(() => ({ up: false, lost: 0, asked: new Set(), waits: false }));
vi.mock('../../src/render/farWaits.ts', () => ({ farWaits: () => line.waits }));
vi.mock('../../src/render/placeModels.ts', () => ({ loadPlace: async (url) => {
  line.asked.add(url);
  if (!line.up) { line.lost++; throw new Error('no line'); }
  const near = new THREE.BoxGeometry(), n = near.getAttribute('position').count;
  for (const name of ['color', 'fx']) near.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * 4).fill(1), 4));
  return { near, far: new THREE.BoxGeometry(), solid: new THREE.BoxGeometry() };
} }));
const { mountR3F } = await import('../gates/_r3f.jsx');
const { whenLoaded } = await import('../_support/whenLoaded.js');
const { useGameStore } = await import('../../src/store/useGameStore.tsx');
const { seedClimate } = await import('../../src/world/climate.ts');
const { greatOnesFound, landmarksInSight } = await import('../../src/world/landmarkField.ts');
const { default: LandmarkModels } = await import('../../src/render/LandmarkModels.tsx');
const { default: Chests } = await import('../../src/drops/Chests.tsx');
const { createShadowSchedule, shadowCasterEpoch, shadowDue, shadowWorldEpoch } = await import('../../src/render/shadowSchedule.ts');
const { lookOver, shade, wayGone } = await import('../../src/render/shadowCasters.ts');

afterEach(() => { vi.useRealTimers(); });

it('the landmarks and the chests come once the line is back', async () => {
  seedClimate(12345);
  while (!greatOnesFound(0, 0, 50)) { /* a few at a time */ }
  useGameStore.setState({ playerPosition: { x: 0, y: 50, z: 0 }, litShrines: [], treasureChestsList: [{ id: 1, position: [4, 51, 4], kind: 'oak' }] });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const r = await mountR3F(<><LandmarkModels /><Chests /></>, { webgpu: true });
  const stand = async () => {
    await r.step(2);
    let landmarks = 0;
    r.three().scene.traverse((o) => { if (/^landmark-(?!lights)/.test(o.name)) landmarks++; });
    const chests = r.three().scene.getObjectByName('chests').getObjectsByProperty('type', 'Mesh').length;
    return [landmarks > 5, chests];
  };
  expect(await stand()).toEqual([false, 0]);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(line.lost, 'SETUP: each was asked for some times').toBeGreaterThan(20);
  expect(await stand()).toEqual([false, 0]);
  line.up = true;
  await vi.advanceTimersByTimeAsync(40_000);
  expect(await stand()).toEqual([true, 1]);
  await r.unmount();
}, 30_000);

it('on a phone, before the first blow, a landmark far off is not fetched, and one that stood near does not go as its player walks off', async () => {
  Object.assign(line, { up: true, waits: true, asked: new Set() });
  const great = landmarksInSight(0, 0).find(({ kind, x, z }) => !/shrine|king|gate|spirit|head/.test(kind) && Math.hypot(x, z) > 500), far = Math.hypot(great.x, great.z);
  const r = await mountR3F(<LandmarkModels />, { webgpu: true });
  /** Whether it is drawn for whoever stands `off` metres from it. */
  const from = async (off) => {
    const p = { x: great.x * (1 - off / far), y: 50, z: great.z * (1 - off / far) };
    useGameStore.setState({ playerPosition: p });
    while (!greatOnesFound(p.x, p.z, 50)) { /* a few at a time */ }
    await r.step(3); await r.step(3);
    return r.three().scene.getObjectsByProperty('name', `landmark-${great.kind}`).some((m) => Math.hypot(m.position.x - great.x, m.position.z - great.z) < 1);
  };
  expect([await from(440), await from(360), await from(440)]).toEqual([false, true, true]);
  const kinds = line.asked.size;
  line.waits = false;
  await from(440);
  expect(line.asked.size, 'the rest comes with the blow').toBeGreaterThan(kinds + 2);
  await r.unmount();
}, 30_000);

it('the lid of a chest that breathes, or opens, has the sun\'s shadow drawn when it can be seen in it, not at every frame', async () => {
  line.up = true;
  const lies = (id, x, more) => ({ id, position: [x, 51, 4], kind: 'gold', ...more });
  useGameStore.setState({ playerPosition: { x: 0, y: 50, z: -8 }, treasureChestsList: [lies(1, 4, { bites: 'lockjaw' }), lies(2, 8)], chestsOpened: [] });
  const r = await mountR3F(<Chests />, { webgpu: true }), { scene } = r.three();
  await whenLoaded(() => scene.getObjectByName('chests').getObjectsByProperty('type', 'Mesh').length > 5, () => r.step(1));
  Object.assign(shade, { ends: [40] }); // a phone's one map: eighty metres in 512 texels, of which it shows a third
  const aim = { dir: { x: 0, y: 1, z: 0 }, centre: { x: 0, y: 50, z: 0 } }, sun = createShadowSchedule();
  let now = 0;
  const drawn = async (seconds) => {
    let n = 0;
    for (let i = 0; i < seconds * 60; i++) {
      await r.step(1);
      scene.updateMatrixWorld(true);
      const seen = [];
      scene.traverseVisible((o) => { seen.push(o); });
      lookOver(seen);
      now += 1000 / 60;
      if (shadowDue(sun, { now, aim, worldEpoch: shadowWorldEpoch(), casterEpoch: shadowCasterEpoch(), way: wayGone[0], step: 80 / 512 / 3 })) n += 1;
    }
    return n;
  };
  await drawn(1);
  const breathes = await drawn(9.2);
  expect(breathes).toBeGreaterThan(4);
  expect(breathes, 'two breaths').toBeLessThan(60);
  useGameStore.setState({ treasureChestsList: [], chestsOpened: [lies(2, 8)] });
  const opens = await drawn(1);
  expect(opens).toBeGreaterThan(4);
  expect(opens).toBeLessThan(31);
  await r.unmount();
}, 30_000);
