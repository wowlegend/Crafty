// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import React from 'react';

// The real MobModel through R3F's own reconciler (_r3f.jsx), round a body of two boxes: what a frame writes on it (the squash, the flash, the edge), never the pixels.

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/drei/web/Html.js', () => ({ Html: () => null }));
vi.mock('../../src/render/characterModels.ts', async () => {
  const { Mesh, BoxGeometry, MeshStandardMaterial } = await import('three'), { rimUniforms, REAL_RIM } = await import('../../src/render/characterStyle.ts');
  const part = (y) => { const m = new Mesh(new BoxGeometry(0.8, 0.8, 0.5), new MeshStandardMaterial()); m.position.y = y; m.material.userData = { rim: rimUniforms(REAL_RIM), told: [REAL_RIM.strength, REAL_RIM.told] }; return m; };
  const Body = () => { const [parts] = React.useState(() => [part(-0.1), part(0.7)]); return parts.map((o) => <primitive key={o.uuid} object={o} />); };
  return { characterModelUrl: () => 'body', characterModel: () => ({ gltf: {}, Body }), anyCharacterModel: () => null, loadCharacterModel: async () => null };
});
const { mountR3F } = await import('./_r3f.jsx');
const { MobModel } = await import('../../src/render/MobModel.jsx');
const { useGameStore } = await import('../../src/store/useGameStore');
const { mobEntity } = await import('../../src/game/mobTypes.js');
const { mayLight } = await import('../../src/game/flashes.ts');
const { FLASH_MS, FLASH_SHARE, SQUASH_MS } = await import('../../src/render/feedbackGrammar.js');
const { REAL_RIM } = await import('../../src/render/characterStyle.ts');
const { WINDUP_MS } = await import('../../src/game/attackTelegraph.js');
const { DEATH_DISSOLVE_MS } = await import('../../src/game/deathFx.js');

let T = 1_000_000;
beforeEach(() => {
  T = 1_000_000;
  vi.spyOn(performance, 'now').mockImplementation(() => T);
});
afterEach(() => { vi.restoreAllMocks(); });

async function mount(type, { elite = null, juice = 1 } = {}) {
  useGameStore.setState({ qualityTier: 'high', juiceIntensity: juice });
  const entity = mobEntity(type, 7, new THREE.Vector3(0, 0, 0));
  if (elite) entity.elite = elite;
  const h = await mountR3F(<MobModel entity={entity} />);
  await h.step(1);
  const root = h.three().scene.children[0];
  const model = root.children[0].children[0]; // inside the group that makes a giant of it
  const parts = [];
  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (o.material.userData?.rim) parts.push(o);
  });
  return { h, entity, model, parts };
}

describe('the mounted MobModel wears the contact sequence', () => {
  it('the drawn model names the mob it draws, so the lookbook matches a model to its own mob, not to one nearby', async () => {
    const { h, entity, model } = await mount('zombie');
    const root = model.parent.parent;
    expect(root.name, 'the group the lookbook counts').toBe('mob');
    expect(root.userData.entity, 'the model\'s own mob').toBe(entity);
    await h.unmount();
  });

  it('a hit whitens the lit band, and then lets go of it', async () => {
    const { h, entity, parts } = await mount('zombie');
    expect(parts.length).toBe(2);
    entity.lastHit = T;
    await h.step(1);
    for (const p of parts) expect(p.material.userData.rim.uFlash.value, 'a part\'s lit-band flash on contact').toBe(FLASH_SHARE);
    T += FLASH_MS + SQUASH_MS + 100;
    await h.step(3);
    for (const p of parts) expect(p.material.userData.rim.uFlash.value, 'the flash after its window').toBe(0);
    await h.unmount();
  });

  it('a hit squashes the model for about 50 ms after the flash, and it then stands at full height', async () => {
    const { h, entity, model } = await mount('zombie');
    expect(model.scale.y, 'at rest').toBe(1);
    entity.lastHit = T;
    await h.step(1);
    T += FLASH_MS + 1;
    await h.step(1);
    expect(model.scale.y, 'the squash at its start: Y to 0.85').toBeCloseTo(0.85, 5);
    expect(model.scale.x, 'the squash at its start: X to 1.10').toBeCloseTo(1.1, 5);
    T += SQUASH_MS + 10;
    await h.step(3);
    expect(model.scale.y, 'after the squash').toBe(1);
    await h.unmount();
  });

  it('a creature of a friend\'s squad strikes with its own body when their browser says it struck', async () => {
    const { h, entity } = await mount('zombie');
    Object.assign(entity, { isMob: undefined, isCompanion: true, swung: true });
    await h.step(1);
    expect(entity.lastAttackTime, 'what its strike clip plays from').toBeGreaterThan(0);
    await h.unmount();
  });

  it('a killing blow shows its contact before the dissolve, and a mob killed mid-windup drops its danger edge', async () => {
    const { h, entity, parts } = await mount('zombie');
    entity.windupUntil = T + WINDUP_MS / 2 + 400;
    T += 400;
    await h.step(1);
    const edge = () => parts[0].material.userData.rim.uRimStrength.value, rest = REAL_RIM.strength;
    expect(edge(), 'a windup heats the edge').toBeGreaterThan(rest * 3);
    mayLight('great', -1e9); // nothing else has just lit up
    // The kill as CombatSystem damageMob writes it: the hit's stamp and the dissolve's in one call.
    entity.lastHit = T;
    entity.health = 0;
    entity.dyingUntil = T + DEATH_DISSOLVE_MS;
    await h.step(1);
    for (const p of parts) expect(p.material.userData.rim.uFlash.value, 'the killing blow\'s lit-band flash').toBe(FLASH_SHARE);
    T += FLASH_MS + SQUASH_MS + 20;
    expect(T < entity.dyingUntil && T < entity.windupUntil, 'still dissolving, the windup not yet due').toBe(true);
    await h.step(3);
    for (const p of parts) expect(p.material.userData.rim.uFlash.value, 'the flash after its window, dissolving').toBe(0);
    expect(edge(), 'a dying mob threatens nothing').toBeCloseTo(rest, 5);
    await h.unmount();
  });

  it('reduced motion (the feedback dial at 0) drops the lit-band flash and the squash', async () => {
    const { h, entity, parts, model } = await mount('zombie', { juice: 0 });
    entity.lastHit = T;
    await h.step(1);
    for (const p of parts) expect(p.material.userData.rim.uFlash.value, 'no lit-band flash at dial 0').toBe(0);
    T += FLASH_MS + 1;
    await h.step(1);
    expect(model.scale.y, 'no squash at dial 0').toBe(1);
    await h.unmount();
  });
});

describe('the mounted MobModel draws a blood lord', () => {
  it('a third taller, its feet on the ground where any mob\'s are', async () => {
    const span = async (elite) => {
      const m = await mount('zombie', { elite });
      const { min, max } = new THREE.Box3().setFromObject(m.model);
      await m.h.unmount();
      return { low: min.y, tall: max.y - min.y };
    };
    const plain = await span(null), lord = await span('bloodlord');
    expect(lord.tall / plain.tall).toBeGreaterThan(1.25);
    expect(lord.low).toBeCloseTo(plain.low, 1);
  });
});
