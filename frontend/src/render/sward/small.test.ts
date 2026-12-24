import { afterEach, expect, it, vi } from 'vitest';
import { Frustum, Matrix4, PerspectiveCamera } from 'three';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
const sizes = async () => { vi.resetModules(); const s = await import('./swardShaders.ts'), l = await import('./leafShaders.ts'), { SWARD_TIERS } = await import('./sward.ts'); return { ...s, LEAVES: l.LEAVES, SWARD_TIERS }; };
/** Everything the lists take, bytes. */
const held = ({ GRASS, LEAVES }: Awaited<ReturnType<typeof sizes>>) => [GRASS, LEAVES].reduce((sum, k) => sum + k.most * 80 + k.slots * (k.words * 8 + 4) + k.lods.length * k.room * 4, 0);

it('a phone gets shorter lists, and its fields still fit the grid they are kept in', async () => {
  const desk = await sizes();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const phone = await sizes();
  expect(held(phone)).toBeLessThan(held(desk) * 0.65);
  for (const { SIDE, CELL, FAR_CELL, SWARD_TIERS } of [desk, phone]) for (const { reach, end } of Object.values(SWARD_TIERS)) {
    expect(reach).toBeLessThanOrEqual((SIDE / 2 - 1) * CELL);
    expect(end * 0.92).toBeLessThanOrEqual(SIDE / 2 * FAR_CELL); // by there it has sunk into the ground
  }
});

/** Most tufts in one view of a full meadow, from any height and any tilt of the lens: they stand on level ground, no further off than the field reaches. */
function mostInSight({ SIDE, LAYERS, CELL, FAR_CELL, HILL_CELL, HILLS }: Awaited<ReturnType<typeof sizes>>, { reach, end }: { reach: number; end: number }, wide: number, tall: number) {
  const lens = new PerspectiveCamera(75, wide / tall, 0.1, 3000), frustum = new Frustum(), m = new Matrix4();
  let most = 0;
  for (const high of [2, 5, 10, 20, 30]) for (const down of [0.3, 0.8, 1.55]) {
    lens.position.y = high; lens.rotation.x = -down; lens.updateMatrixWorld();
    const planes = frustum.setFromProjectionMatrix(m.multiplyMatrices(lens.projectionMatrix, lens.matrixWorldInverse)).planes.slice(0, 4);
    const field = (apart: number, from: number, to: number, r: number) => {
      let n = 0;
      for (let i = 0.5 - SIDE / 2; i < SIDE / 2; i++) for (let j = 0.5 - SIDE / 2; j < SIDE / 2; j++) {
        const x = i * apart, z = j * apart, off = Math.hypot(x, high, z);
        if (off >= from && off <= to && planes.every((p) => p.normal.x * x + p.normal.z * z + p.constant > -r)) n++;
      }
      return n;
    };
    most = Math.max(most, field(CELL, 0, reach, 1) + field(CELL, 0, reach * 0.55, 0.5) + field(FAR_CELL, reach * 0.68, end * 0.95, 1.5) + (LAYERS > 3 ? field(HILL_CELL, end * 0.68, end * HILLS * 0.95, 3) : 0));
  }
  return most;
}
it('its list has room for every tuft in sight, however high the eye and however it is tilted', async () => {
  const desk = await sizes();
  expect(mostInSight(desk, desk.SWARD_TIERS.high, 1920, 1080)).toBeLessThan(desk.MOST);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const phone = await sizes();
  expect(mostInSight(phone, phone.SWARD_TIERS.high, 1673, 770)).toBeLessThan(phone.MOST);
});
