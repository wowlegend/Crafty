// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';

/**
 * A uniform a component writes each frame must be the one its material draws with. Since @react-three/fiber 9.8 the
 * `uniforms` JSX prop is merged into the material's own object, entry by entry (`{ ...uniform }` for a new name), so a
 * component that keeps its own `uniforms` and writes `.value` on it each frame writes to a copy the GPU never sees: the
 * sparks would freeze at their first frame. The material is the factory's own object (world/GPUSparkSystem.jsx), which keeps it.
 * The motes' copy of this check is in mote-presence-gates (opacity follows the presence).
 */
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const { GPUSparkSystem } = await import('../../src/world/GPUSparkSystem.jsx');

let r = null;
afterEach(async () => {
  if (r) await r.unmount();
  r = null;
});

describe('the spark material draws with the clock the component advances', () => {
  it('uTime on the live material moves between frames', async () => {
    r = await mountR3F(<GPUSparkSystem />);
    let mesh = null;
    r.three().scene.traverse((o) => { if (o.isInstancedMesh) mesh = o; });
    expect(mesh, 'SETUP: GPUSparkSystem mounted no instanced mesh').not.toBeNull();
    await r.step(1);
    const first = mesh.material.uniforms.uTime.value;
    await new Promise((done) => setTimeout(done, 20));
    await r.step(1);
    expect(mesh.material.uniforms.uTime.value, 'the material never sees the clock the frame writes').toBeGreaterThan(first);
  });
});
