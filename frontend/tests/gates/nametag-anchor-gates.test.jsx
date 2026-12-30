// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import React, { act } from 'react';

// THE MOUNTED NAMETAG STANDS WHERE eliteLook.js SAYS (W3-A PR A round 2). tests/render/rankWear.test.tsx proves
// nametagY clears every hostile's silhouette, crest and banner; this proves render/Nametags.jsx PLACES the tag there: it
// mounts the real Nametags through R3F's own reconciler (tests/gates/_r3f.jsx), puts mobs in the real ECS world beside the player, steps a frame, and reads each tag's position.
// A rank set after the tag first drew (a stage, a late spawn field) moves it on the next frame.
// BLIND SPOT: no pixels; whether the tag reads over a crest is judged on the lookbook's elite frames.
//
// Mutation-Proof: via scripts/dev/mutate.sh against these 2 tests, each RED, an identity mutant SURVIVED:
//   K11a the tag at a fixed 2.4 m again -> "every tag stands at nametagY"
//   K11b the height worked out once, never on a rank change -> "a rank set after"

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const { Nametags } = await import('../../src/render/Nametags.jsx');
const { ecs } = await import('../../src/ecs/world.js');
const { useGameStore } = await import('../../src/store/useGameStore');
const { setActive } = await import('../../src/input/inputState.ts');
const { expose, takePicture } = await import('../../src/render/snapshot.ts');
const { mobEntity } = await import('../../src/game/mobTypes.js');
const { convertMobToAlly } = await import('../../src/game/allegiance.js');
const { applyFusion } = await import('../../src/game/hybrids.js');
const { nametagY, NAMETAG_Y } = await import('../../src/night/eliteLook.js');

const added = [];
const addMob = (type, x, elite) => {
  const e = mobEntity(type, `${type}-${x}`, new THREE.Vector3(x, 10, 0));
  if (elite) e.elite = elite;
  e.health -= 1; // a common one wears a tag once it is hurt
  added.push(ecs.add(e));
  return e;
};
afterEach(() => { for (const e of added.splice(0)) ecs.remove(e); });

/** The world position of the tag drawn for `entity`: the tag group that follows it (its x, its z). */
function tagOf(h, entity) {
  const hits = [];
  h.three().scene.traverse((o) => {
    if (o.type === 'Group' && o.visible && o.parent?.parent === h.three().scene && o.position.x === entity.position.x && o.position.z === entity.position.z) hits.push(o);
  });
  return hits;
}

describe('the mounted nametag faces the camera', () => {
  it('the tag\'s plane is turned to the view, wherever the camera looks from', async () => {
    useGameStore.setState({ playerPosition: { x: 0, y: 10, z: -4 } });
    const e = addMob('zombie', 0);
    const h = await mountR3F(<Nametags />);
    const { camera } = h.three();
    for (const from of [[0, 12, -4], [5, 20, 3]]) {
      camera.position.set(...from);
      camera.lookAt(e.position);
      camera.updateMatrixWorld();
      await h.step(1);
      const face = new THREE.Vector3(0, 0, 1).applyQuaternion(tagOf(h, e)[0].quaternion);
      const back = camera.getWorldDirection(new THREE.Vector3()).negate();
      expect(face.distanceTo(back), `seen from ${from}`).toBeCloseTo(0, 5);
    }
    await h.unmount();
  });
});

it('one whose body is still on its way is named by nothing in the empty air', async () => {
  useGameStore.setState({ playerPosition: { x: 0, y: 10, z: -4 } });
  const e = Object.assign(addMob('zombie', 0), { unmade: true });
  const h = await mountR3F(<Nametags />);
  await h.step(1);
  expect(tagOf(h, e)).toHaveLength(0);
  e.unmade = false;
  await h.step(1);
  expect(tagOf(h, e)).toHaveLength(1);
  await h.unmount();
});

it('two bound monsters braided into one: the name over it is what they became', async () => {
  useGameStore.setState({ playerPosition: { x: 0, y: 10, z: -4 } });
  const mine = [['duskhound', -1], ['skeleton', 1]].map(([type, x]) => convertMobToAlly(ecs, addMob(type, x)));
  const h = await mountR3F(<Nametags />);
  const said = () => { const out = []; h.three().scene.traverse((o) => { if (typeof o.text === 'string') out.push(o.text); }); return out; };
  await h.step(1);
  expect(said()).toEqual(expect.arrayContaining(['Duskhound', 'Bonepicker']));
  await act(async () => { added.push(applyFusion(ecs, mine[0], mine[1])); });
  await h.step(1);
  expect(said()).toEqual(['Grimhound']);
  await h.unmount();
});

describe('the mounted nametag stands at nametagY', () => {
  it('every tag stands at nametagY over its mob: a crest and a crown raise it, a low mob keeps 2.4 m', async () => {
    useGameStore.setState({ playerPosition: { x: 0, y: 10, z: -4 } });
    const mobs = [addMob('spider', -6), addMob('zombie', -3, 'ember'), addMob('zombie', 0, 'captain'), addMob('moss_brute', 3), addMob('emberhusk', 6, 'captain')];
    const h = await mountR3F(<Nametags />);
    await h.step(1);
    for (const e of mobs) {
      const tags = tagOf(h, e);
      expect(tags.length, `${e.type} ${e.elite ?? 'plain'}: one tag drawn over it`).toBe(1);
      expect(tags[0].position.y - e.position.y, `${e.type} ${e.elite ?? 'plain'}: the tag's height`).toBeCloseTo(nametagY(e), 6);
    }
    expect(nametagY(mobs[0]), 'the presence twin: the spider keeps 2.4 m').toBe(NAMETAG_Y);
    expect(nametagY(mobs[1]), 'the ember zombie\'s crest raises its tag').toBeGreaterThan(NAMETAG_Y);
    await h.unmount();
  });

  it('a rank set, or a sculpted body drawn, after the tag first drew moves the tag on the next frame', async () => {
    useGameStore.setState({ playerPosition: { x: 0, y: 10, z: -4 } });
    const e = addMob('zombie', 0);
    const h = await mountR3F(<Nametags />);
    await h.step(1);
    const plain = tagOf(h, e)[0].position.y - e.position.y;
    expect(plain, 'the plain zombie').toBeCloseTo(nametagY(e), 6);
    e.elite = 'ember';
    await h.step(1);
    const crested = tagOf(h, e)[0].position.y - e.position.y;
    expect(crested, 'the zombie, an ember elite now').toBeCloseTo(nametagY(e), 6);
    expect(crested, 'the crest raised the tag').toBeGreaterThan(plain);
    e.bodyTop = 1.6;
    await h.step(1);
    expect(tagOf(h, e)[0].position.y - e.position.y, 'the tag hangs where the box\'s head was').toBeCloseTo(1.86, 6);
    e.missionSize = 2.3;
    await h.step(1);
    expect(tagOf(h, e)[0].position.y - e.position.y, 'over the giant that a heart has made of it').toBeCloseTo(1.86 * 2.3, 6);
    await h.unmount();
  });
});

describe('the health bars', () => {
  it('are one draw: a fighter\'s board and its health over it, none for a friend, none left when a mob goes', async () => {
    useGameStore.setState({ playerPosition: { x: 0, y: 10, z: -4 } });
    const half = addMob('zombie', -3), whole = addMob('zombie', 3);
    half.health = half.maxHealth / 2; whole.health = whole.maxHealth * 0.9; // a plain one unhurt wears no tag
    addMob('pig', 0);
    const h = await mountR3F(<Nametags />);
    await h.step(1);
    const bars = h.three().scene.getObjectByName('nametag-bars');
    const tagAt = (x) => tagOf(h, { position: { x, z: 0 } })[0].scale.x;
    const wide = (i) => { const m = new THREE.Matrix4(), s = new THREE.Vector3(); bars.getMatrixAt(i, m); m.decompose(new THREE.Vector3(), new THREE.Quaternion(), s); return s.x; };
    expect(bars.count).toBe(4);
    expect([0, 1, 2, 3].map(wide)).toEqual([1.03 * tagAt(-3), 0.5 * tagAt(-3), 1.03 * tagAt(3), 0.9 * tagAt(3)].map((x) => expect.closeTo(x, 4)));
    ecs.remove(added.shift());
    await h.step(2);
    expect(bars.count, 'a bar stayed in the air over nothing').toBe(2);
    await h.unmount();
  });
});

it('the frame a picture is made of has no name and no bar in it, and the next one has them again', async () => {
  useGameStore.setState({ playerPosition: { x: 0, y: 10, z: -4 } });
  const e = addMob('zombie', 0);
  const h = await mountR3F(<Nametags />);
  const bars = () => h.three().scene.getObjectByName('nametag-bars').visible;
  await h.step(1);
  expect([tagOf(h, e).length, bars()], 'SETUP: a hurt one wears its tag').toEqual([1, true]);
  setActive(true);
  const taken = takePicture();
  await h.step(1);
  expect([tagOf(h, e).length, bars()]).toEqual([0, false]);
  expose({ getContext: () => { throw new Error('no card here'); } }, null);
  await taken;
  await h.step(1);
  expect([tagOf(h, e).length, bars()]).toEqual([1, true]);
  setActive(false);
  await h.unmount();
});
