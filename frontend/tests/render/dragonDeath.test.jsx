// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { modelsFromDisk } from './_modelsFromDisk.js';

// The killing blow's slow motion was a statue tipping over: the model carries a death, dragonPose plays one from the moment
// the fight's record gives, and the body never handed that moment on.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { DragonBody, loadDragon } = await import('../../src/render/DragonBody.jsx');
const { DRAGON_MODEL_URL } = await import('../../src/render/dragonModel.js');
const { bossCombat, resetBossCombat } = await import('../../src/game/bossCombat.ts');
const { worldNow } = await import('../../src/game/worldClock.ts');

it('a slain dragon throws its head up and falls by its own clip', async () => {
  const { gltf } = await loadDragon(DRAGON_MODEL_URL);
  const h = await mountR3F(<DragonBody gltf={gltf} edgeColor="#c084fc" bossPhase={0} glowIntensity={1} headMatRef={{ current: null }} holdRamp={0.8} />);
  const head = () => { const { scene } = h.three(); scene.updateMatrixWorld(true); return scene.getObjectByName('head').getWorldPosition(new THREE.Vector3()).y; };
  Object.assign(bossCombat, { active: true, health: 100 });
  await h.step(10);
  const alive = head();
  Object.assign(bossCombat, { active: false, health: 0, dyingAt: worldNow() - 300 });
  await h.step(20);
  expect(head() - alive).toBeGreaterThan(0.3);
  await h.unmount();
  resetBossCombat(bossCombat);
});
