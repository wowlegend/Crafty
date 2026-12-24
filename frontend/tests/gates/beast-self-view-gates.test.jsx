// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';

/**
 * THE PLAYER'S OWN BEAST, SEEN AND NOT SEEN (render/BeastAvatar.tsx, with the real models). From behind, where the held view
 * hangs, the whole beast draws; looking out of the player's own eyes, or from inside its body with the boom folded in a tunnel,
 * nothing of it draws or writes depth, and it still casts its shadow. It stands with its feet on the floor its capsule rests
 * on, and it faces the way its player looks.
 */
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { modelsFromDisk } = await import('../render/_modelsFromDisk.js');
modelsFromDisk();
const { mountR3F } = await import('./_r3f.jsx');
const { BEASTS, BEAST_ELEMENTS } = await import('../../src/render/beastForms.ts');
const { loadCharacterModel } = await import('../../src/render/characterModels.ts');
const { BeastAvatar } = await import('../../src/render/BeastAvatar.tsx');
const { BEAST_FORMS } = await import('../../src/game/beasts.js');
const { CONTROLLER_OFFSET } = await import('../../src/game/kinematicMove.js');
const { EYE_HEIGHT_M } = await import('../../src/combat/swingOrigin.js');
const { BOOM_AIM_Y, BOOM_DIST_M } = await import('../../src/game/transformCam.js');
const { useGameStore } = await import('../../src/store/useGameStore');
const { markFollowView } = await import('../../src/render/followView.js');
// Their moves are unzipped off this thread, so no count of frames says when they are here.
await Promise.all(BEAST_ELEMENTS.map((el) => loadCharacterModel(BEASTS[el].url)));

let r = null;
afterEach(async () => {
  await r?.unmount();
  r = null;
  markFollowView(false);
  useGameStore.setState({ beastFormActive: false, activeBeastForm: null });
});

const YAW = 0.7;
async function become(el) {
  useGameStore.setState({ beastFormActive: true, activeBeastForm: el });
  r = await mountR3F(<BeastAvatar />);
  const { camera, scene } = r.three();
  camera.rotation.set(0, YAW, 0, 'YXZ');
  await r.step(90); // past its entrance
  expect(scene.getObjectByName('beast-body'), 'SETUP: the beast has not loaded').toBeTruthy();
  return { camera, scene };
}
/** The meshes of the body, each as the camera at `p` would draw it. */
function drawnFrom(scene, camera, p) {
  camera.position.set(...p);
  scene.updateMatrixWorld(true); camera.updateMatrixWorld(true);
  const out = [];
  scene.getObjectByName('beast-body').traverse((o) => {
    if (!o.isSkinnedMesh) return;
    o.onBeforeRender(null, scene, camera, o.geometry, o.material, null);
    out.push({ drawn: o.material.colorWrite, depth: o.material.depthWrite, caster: o.castShadow, name: o.name });
  });
  return out;
}

describe('the player\'s own beast', () => {
  it.each(BEAST_ELEMENTS)('%s: draws from behind and never from within', async (el) => {
    const { camera, scene } = await become(el);
    const back = [Math.sin(YAW) * BOOM_DIST_M, BOOM_AIM_Y, Math.cos(YAW) * BOOM_DIST_M];
    const behind = drawnFrom(scene, camera, back);
    expect(behind.length).toBeGreaterThan(0);
    expect(behind.every((m) => m.drawn && m.depth)).toBe(true);
    for (const [why, p, follow] of [['at the eye', [0, EYE_HEIGHT_M, 0], true], ['at the eye before the follow has the view', [0, EYE_HEIGHT_M, 0], false],
      ['with a shake on the follow', [1.4, EYE_HEIGHT_M, 0.6], true], ['with the boom folded into the body', back.map((v) => v * 0.12), false]]) {
      markFollowView(follow);
      const parts = drawnFrom(scene, camera, p);
      expect(parts.filter((m) => m.drawn || m.depth), `${el}: drawn ${why}`).toEqual([]);
      expect(parts.some((m) => m.caster), `${el}: no shadow ${why}`).toBe(true);
    }
  });

  it.each(BEAST_ELEMENTS)('%s: has its feet on the floor and its head where its player looks', async (el) => {
    const { scene } = await become(el);
    scene.updateMatrixWorld(true);
    const form = BEAST_FORMS[el];
    const floor = -(form.halfHeight + form.radius + CONTROLLER_OFFSET);
    const body = scene.getObjectByName('beast-body');
    expect(new THREE.Vector3().setFromMatrixPosition(body.matrixWorld).y).toBeCloseTo(floor, 3);
    let head = null, hips = null;
    body.traverse((o) => { if (o.isBone && o.name === 'head') head ??= o; if (o.isBone && o.name === 'hips') hips ??= o; });
    const ahead = head.getWorldPosition(new THREE.Vector3()).sub(hips.getWorldPosition(new THREE.Vector3())).setY(0).normalize();
    expect(ahead.dot(new THREE.Vector3(-Math.sin(YAW), 0, -Math.cos(YAW))), `${el} looks back at the camera`).toBeGreaterThan(0.8);
    if (el === 'lightning') return; // it hangs on its wings
    let low = Infinity;
    body.traverse((o) => { if (o.isBone && /^(foot|hand)_/.test(o.name) && !(el === 'arcane' && /^hand/.test(o.name))) low = Math.min(low, o.getWorldPosition(new THREE.Vector3()).y); });
    expect(low - floor, `${el}: its lowest foot`).toBeGreaterThan(-0.02);
    expect(low - floor, `${el}: its lowest foot`).toBeLessThan(0.35);
  });
});
