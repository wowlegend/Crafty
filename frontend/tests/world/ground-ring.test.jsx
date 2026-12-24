// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { createGroundIndex } from '../../src/world/groundIndex.js';
import { landmarkAt } from '../../src/world/shrines.js';
import { chunkOf } from '../../src/world/chunkLayout.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { HOLD } from '../../src/night/shrineHold.js';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('../gates/_r3f.jsx');
const { HoldRing } = await import('../../src/night/shrineHoldViews.jsx');
const { DuelRing } = await import('../../src/net/ui/DuelRing.tsx');
const { EYE_OVER_SOLES_M } = await import('../../src/net/play.ts');

// The ring of a shrine's hold on the worker's own ground. It was one flat disc: under the ground all the way round at the
// second shrine from home, and leaving it for a few seconds loses the hold.
const posted = [];
let handler;
const standIn = { postMessage: (m) => posted.push(m), set onmessage(fn) { handler = fn; }, get onmessage() { return handler; } };
const own = Object.getOwnPropertyDescriptor(globalThis, 'self');
const asWorker = async (fn) => {
  Object.defineProperty(globalThis, 'self', { value: standIn, configurable: true, writable: true });
  try { return await fn(); } finally { Object.defineProperty(globalThis, 'self', own); }
};
const send = (type, payload) => handler({ data: { type, payload } });
beforeAll(() => asWorker(() => import('../../src/world/terrain.worker.js')));

let view = null;
afterEach(async () => { await view?.unmount(); view = null; useGameStore.setState({ shrineHold: null, duel: null }); });

async function groundRound(site) {
  await asWorker(() => {
    send('init', {});
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) send('generate', { cx: site.cx + i, cz: site.cz + j });
  });
  const index = createGroundIndex();
  for (const m of posted.splice(0)) if (m.type === 'chunk_mesh') index.setChunk(m.payload.cx, m.payload.cz, m.payload);
  return index;
}

describe('the ring of a hold at a shrine', () => {
  it.each([[2, -7], [6, -5]])('at the shrine in chunk (%i, %i) it lies on the ground all the way round', async (cx, cz) => {
    const site = landmarkAt(cx, cz);
    expect(site?.type, 'SETUP: no shrine stands here').toBe(0);
    const index = await groundRound(site);
    useGameStore.setState({
      getMobFloor: index.floorAt, getMobGroundLevel: index.topAt,
      shrineHold: { key: `${cx}_${cz}`, x: site.worldX, y: site.surfaceY + 0.15, z: site.worldZ, startedAt: 0, wave: 1, left: 2, outsideSince: null },
    });
    view = await mountR3F(<HoldRing />);
    const mesh = view.three().scene.getObjectByName('hold-ring');
    const p = mesh.geometry.getAttribute('position');
    let feet = 0, trunks = 0;
    const off = [];
    for (let i = 1; i < p.count; i += 4) { // the edge's outer line
      const x = mesh.position.x + p.getX(i), y = p.getY(i), z = mesh.position.z + p.getZ(i);
      expect(Math.hypot(p.getX(i), p.getZ(i))).toBeCloseTo(HOLD.defendRadius, 3);
      feet += 1;
      const floor = index.floorAt(x, z, y + 0.5); // not topAt: the Rift's island hangs over the first shrine. Infinity: it is buried
      if (floor !== Infinity && floor - y > 2.5) { trunks += 1; continue; } // the ring passes through a tree
      if (!(y - floor > 0.02 && y - floor < 0.35)) off.push(`(${x.toFixed(1)}, ${z.toFixed(1)}): ${(y - floor).toFixed(2)} m over the ground in chunk ${chunkOf(x)}_${chunkOf(z)}`);
    }
    expect(off, `${off.length} of ${feet}`).toEqual([]);
    expect(trunks, 'most of the ring in trees: this measured little').toBeLessThan(feet / 10);
  });

  it('it turns red while the player is outside, on the same ring', async () => {
    useGameStore.setState({ shrineHold: { key: '2_-7', x: 40, y: 45, z: -104, startedAt: 0, wave: 1, left: 2, outsideSince: null } });
    view = await mountR3F(<HoldRing />);
    const mesh = view.three().scene.getObjectByName('hold-ring'), inside = mesh.geometry;
    expect(mesh.material.color.getHexString()).toBe('ffffff');
    const { act } = await import('@react-three/fiber');
    await act(async () => useGameStore.setState({ shrineHold: { ...useGameStore.getState().shrineHold, outsideSince: 5 } }));
    expect(mesh.geometry).toBe(inside);
    expect(mesh.material.color.r).toBeGreaterThan(mesh.material.color.g * 3);
  });
});

it('the ring of a friendly battle in a hall under the land lies on the hall\'s floor, in its walls too', async () => {
  useGameStore.setState({
    getMobFloor: (x) => (Math.abs(x) < 8 ? 6 : Infinity), getMobGroundLevel: () => 40,
    duel: { phase: 'fight', in: [0, 1], at: [0, 6 + EYE_OVER_SOLES_M, 0], wins: {}, hearts: {}, n: 1, hit: null, won: null },
  });
  view = await mountR3F(<DuelRing />);
  const p = view.three().scene.getObjectByName('duel-ring').geometry.getAttribute('position');
  for (let i = 1; i < p.count; i += 4) expect(p.getY(i)).toBeCloseTo(6.12, 1);
});
