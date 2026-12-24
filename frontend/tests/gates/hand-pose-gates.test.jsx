// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import { whenLoaded } from '../_support/whenLoaded.js';

/**
 * THE FIST STAYS IN FRAME THROUGH EVERY SWING AND THE HEAVY CHARGE (render/handPose.js).
 *
 * The swing and the charge were authored in metres for the world camera at 75 degrees; the viewmodel draws at 60, and
 * the window runs from a phone in portrait to 32:9. This projects the fist's own box
 * (FIST) through the viewmodel camera at every step of every cut the weapons have and at every level of the charge, from the anchors handAnchors gives each aspect, and measures how much of
 * each box's projected extent is inside the frame. A gesture fitted to nothing would pass that, so each one must also
 * still move: the sweeps cross a stated share of the frame and the charge draws the fist toward the camera.
 * The second half mounts StableMagicHands through R3F (tests/gates/_r3f.jsx) at an iPad's portrait aspect and reads
 * back the right hand's pose after a swing frame and at full charge, so the component is shown to play these poses.
 * BLIND SPOT: nothing is drawn; how the swing reads on a GPU is the open REVIEW:w2e:hands-in-motion-unseen.
 */
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
// drei's own build reaches a second copy of R3F, whose hooks see no Canvas; the ink outline draws nothing here anyway.
const { mountR3F } = await import('./_r3f.jsx');
(await import('../render/_modelsFromDisk.js')).modelsFromDisk();
const { ViewmodelCamera, handAnchors, HAND_REST_ROT, FIST, VIEWMODEL } = await import('../../src/render/viewmodel.js');
const { swingPose, swingFit, chargePose, chargeFit, castPose, frameScale, fistShareInFrame, CHARGE, CAST, FIST_SHARE_MIN } = await import('../../src/render/handPose.js');
/** Halfway through the cast (the Player holds attackType 'spell' 150 ms, render/playerRender.jsx CAST_S). */
const CAST_MID_S = 0.075;
const { slashSweep, pressSwing, _resetStringForTest } = await import('../../src/game/meleeString.js');
const { pressHeavy, cancelHeavy, HEAVY_HOLD_MS, HEAVY_CHARGE_MS } = await import('../../src/game/heavyAttack.js');
const { StableMagicHands, HELD_REST } = await import('../../src/render/playerRender.jsx');
const { installLookbookSeam, _resetLookbookForTest } = await import('../../src/render/lookbookSeam.js');
const { act } = await import('react');
const { useGameStore } = await import('../../src/store/useGameStore');
const { ALL_WEAPONS, weaponMoves } = await import('../../src/game/weapons.ts');

const REST = HAND_REST_ROT.right;
const PARTS = [FIST];
const SWEEPS = [1, 2, 3].map((step) => ({ step, sweep: slashSweep(step) }));
/** One sweep of each cut that any weapon makes. */
const CUTS = [...new Map(ALL_WEAPONS.flatMap((w) => weaponMoves(w.name).sweeps).map((sweep) => [sweep.cut, sweep])).values()];
const STEPS = 48;

const corners = ({ pos, size }) => {
  const out = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    out.push(new THREE.Vector3(pos[0] + (sx * size[0]) / 2, pos[1] + (sy * size[1]) / 2, pos[2] + (sz * size[2]) / 2));
  }
  return out;
};

/** The smallest share, over the fist and the knuckle plate, of a projected box extent inside the frame. */
function worstShare(pose, cam) {
  const hand = new THREE.Object3D();
  hand.position.copy(pose.position);
  hand.rotation.set(pose.rotation[0], pose.rotation[1], pose.rotation[2]);
  hand.updateMatrixWorld(true);
  let worst = 1;
  for (const p of PARTS) {
    const n = corners(p).map((c) => c.applyMatrix4(hand.matrixWorld).applyMatrix4(cam.projectionMatrix));
    const x0 = Math.min(...n.map((v) => v.x)), x1 = Math.max(...n.map((v) => v.x));
    const y0 = Math.min(...n.map((v) => v.y)), y1 = Math.max(...n.map((v) => v.y));
    const inX = Math.max(0, Math.min(x1, 1) - Math.max(x0, -1)), inY = Math.max(0, Math.min(y1, 1) - Math.max(y0, -1));
    worst = Math.min(worst, (inX * inY) / ((x1 - x0) * (y1 - y0)));
  }
  return worst;
}

function camAt(aspect) {
  const cam = new ViewmodelCamera();
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
  return cam;
}

const halfWidth = (pose, aspect) => -pose.position.z * Math.tan(THREE.MathUtils.degToRad(VIEWMODEL.fov) / 2) * aspect;
const PHONE = 0.46;
const IPAD_PORTRAIT = 820 / 1180;
const ASPECTS = [PHONE, IPAD_PORTRAIT, 0.75, 1.0, 4 / 3, 1.6, 2.4, 3.56];
/** A phone in portrait leaves even the resting fist partly out (its own rest gate allows 90%), so it is held to less. */
const minShare = (aspect) => (aspect < 0.6 ? 0.85 : 0.9);

describe('every step of every swing, and every level of the charge, keeps the fist in frame', () => {
  it('every cut of every weapon, at every aspect from a phone in portrait to 32:9, and the fist still goes somewhere', () => {
    expect(CUTS.map((c) => c.cut).sort()).toEqual(['across', 'back', 'down', 'slam', 'thrust']);
    for (const aspect of ASPECTS) {
      const cam = camAt(aspect);
      const anchor = handAnchors(aspect).right;
      for (const sweep of CUTS) {
        const fit = swingFit(sweep, anchor, aspect);
        let worst = 1, turned = 1, far = 0;
        for (let i = 0; i <= STEPS; i++) {
          const pose = swingPose(i / STEPS, sweep, anchor, aspect, fit);
          worst = Math.min(worst, worstShare(pose, cam));
          far = Math.max(far, pose.position.distanceTo(anchor));
          turned = Math.min(turned, worstShare({ position: anchor, rotation: pose.rotation }, cam));
        }
        const at = `aspect ${aspect.toFixed(2)}, ${sweep.cut}`;
        // A hammer over the shoulder is partly out of an upright screen by its turn alone; the swing may not make it worse.
        expect(worst, `${at}: ${(worst * 100).toFixed(0)}% in frame`).toBeGreaterThanOrEqual(Math.min(minShare(aspect), turned));
        expect(far, `${at}: the fist only goes ${far.toFixed(2)} m`).toBeGreaterThan(0.3);
      }
    }
  });

  it('the blade turns with the hand: it leads the cut through the middle and ends where the cut goes', () => {
    const ENDS = { across: [-1, 0, 0], back: [1, 0, 0], down: [-0.85, -0.5, 0], thrust: [0, 0.2, -1], slam: [0, -0.4, -0.9] };
    for (const sweep of CUTS) {
      const blade = (t) => new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(...swingPose(t, sweep, handAnchors(1.6).right, 1.6).rotation));
      expect(blade(0.45).z, `${sweep.cut}: points away from the eye`).toBeLessThan(-0.7);
      expect(blade(1).dot(new THREE.Vector3(...ENDS[sweep.cut]).normalize()), `${sweep.cut}: its end`).toBeGreaterThan(0.95);
    }
  });

  it('the heavy charge from its first level to full, at every aspect', () => {
    let checked = 0;
    for (const aspect of ASPECTS) {
      const cam = camAt(aspect);
      const anchor = handAnchors(aspect).right;
      const fit = chargeFit(anchor, aspect, REST);
      for (let i = 0; i <= STEPS; i++) {
        const share = worstShare(chargePose(i / STEPS, anchor, aspect, fit, undefined, REST), cam);
        expect(share, `aspect ${aspect.toFixed(2)}, charge ${(i / STEPS).toFixed(2)}: ${(share * 100).toFixed(0)}% in frame`)
          .toBeGreaterThanOrEqual(minShare(aspect));
        checked += 1;
      }
    }
    expect(checked).toBe(ASPECTS.length * (STEPS + 1));
  });

  it('still moves: step 1 and the finisher cross the frame, step 2 comes back, the charge draws the fist in', () => {
    const travel = (sweep, aspect) => {
      const anchor = handAnchors(aspect).right;
      const fit = swingFit(sweep, anchor, aspect, REST);
      let most = 0;
      for (let i = 0; i <= STEPS; i++) {
        const pose = swingPose(i / STEPS, sweep, anchor, aspect, fit, undefined, REST);
        most = Math.max(most, Math.abs(pose.position.x - anchor.x) / halfWidth(pose, aspect));
      }
      return most;
    };
    const rows = [];
    for (const aspect of [IPAD_PORTRAIT, 4 / 3, 1.6, 2.4]) {
      rows.push([aspect, travel(SWEEPS[0].sweep, aspect), travel(SWEEPS[1].sweep, aspect), travel(SWEEPS[2].sweep, aspect)]);
      const anchor = handAnchors(aspect).right;
      const full = chargePose(1, anchor, aspect, chargeFit(anchor, aspect, REST), undefined, REST);
      expect(anchor.z - full.position.z, `aspect ${aspect.toFixed(2)}: the charge no longer draws the fist toward the camera`)
        .toBeLessThan(-0.05);
      expect(full.rotation[0] - REST[0], 'the charge keeps its whole turn: only the offset is fitted').toBeCloseTo(CHARGE.turn[0], 9);
    }
    for (const [aspect, s1, s2, s3] of rows) {
      expect(s1, `aspect ${aspect.toFixed(2)}: step 1 crosses ${(s1 * 100).toFixed(0)}% of the half-width`).toBeGreaterThanOrEqual(0.5);
      expect(s3, `aspect ${aspect.toFixed(2)}: the finisher crosses ${(s3 * 100).toFixed(0)}%`).toBeGreaterThan(s1);
      expect(s2, `aspect ${aspect.toFixed(2)}: step 2 moves ${(s2 * 100).toFixed(0)}%`).toBeGreaterThanOrEqual(0.05);
    }
    expect(rows.find(([a]) => a === 1.6)[2], 'landscape: step 2 should come back across a fifth of the half-width').toBeGreaterThanOrEqual(0.2);
    expect(rows.length).toBe(4);
  });

  it('the authored offsets are turned into the same share of the frame at 60 degrees and the window\'s aspect', () => {
    const k = frameScale(1.6);
    const ratio = Math.tan(THREE.MathUtils.degToRad(30)) / Math.tan(THREE.MathUtils.degToRad(37.5));
    expect(k.y).toBeCloseTo(ratio, 9);
    expect(k.x).toBeCloseTo(ratio, 9);
    expect(frameScale(IPAD_PORTRAIT).x).toBeCloseTo((ratio * IPAD_PORTRAIT) / 1.6, 9);
    expect(frameScale(IPAD_PORTRAIT).y).toBeCloseTo(ratio, 9);
  });
});

let r = null;
afterEach(async () => {
  cancelHeavy();
  _resetStringForTest();
  if (r) await r.unmount();
  r = null;
});

describe('StableMagicHands plays the fitted poses (mounted through R3F at an iPad\'s portrait aspect)', () => {
  const findHands = (scene) => ['hand-right-anchor', 'hand-left-anchor'].map((n) => scene.getObjectByName(n)).filter(Boolean);

  it('a swing frame puts the right fist where swingPose puts it, and the wand holds its rest pose in the fist', async () => {
    useGameStore.setState((s) => ({ equipment: { ...s.equipment, weapon: null } }));
    const attackStartTime = { current: 0 };
    r = await mountR3F(<StableMagicHands selectedBlock={null} attackType="melee" attackStartTime={attackStartTime} />, { width: 820, height: 1180 });
    await r.step(30); // the hand's clock must be past zero: a start at 0 or below reads as no attack
    const clock = r.three().clock;
    attackStartTime.current = clock.elapsedTime - 0.02;
    await r.step(6);
    const elapsed = clock.elapsedTime - attackStartTime.current;
    const sweep = slashSweep(1);
    expect(elapsed, 'SETUP: the swing is over before the read').toBeLessThan(sweep.durationS);
    const hands = findHands(r.three().scene);
    expect(hands.length, 'SETUP: the two gauntlets were not found').toBe(2);
    const right = hands.find((h) => h.children.some((c) => c.userData.rest));
    const aspect = 820 / 1180;
    const anchor = handAnchors(aspect).right;
    const want = swingPose(Math.min(1, elapsed / sweep.durationS), sweep, anchor, aspect, swingFit(sweep, anchor, aspect, REST), undefined, REST);
    expect(right.position.distanceTo(want.position), 'the hand is not on the fitted sweep').toBeLessThan(0.012);
    expect(right.position.distanceTo(anchor), 'SETUP: the hand did not swing').toBeGreaterThan(0.05);
    const wand = right.children.find((c) => c.userData.rest);
    expect(wand.userData.rest).toBe(HELD_REST.wand);
    expect(wand.rotation.toArray().slice(0, 3)).toEqual([...HELD_REST.wand.rotation]);
  });

  it('step 2 of the string plays its own cut, and a resize to landscape moves it with the frame', async () => {
    const attackStartTime = { current: 0 };
    r = await mountR3F(<StableMagicHands selectedBlock={null} attackType="melee" attackStartTime={attackStartTime} />, { width: 430, height: 932 });
    await r.step(30);
    const clock = r.three().clock;
    const right = () => findHands(r.three().scene).find((h) => h.children.some((c) => c.userData.rest));
    const sweep = slashSweep(2);
    /** Two presses, the second inside the string window, then a new start on the hand's clock 0.1 s back. */
    const stepTwo = async () => {
      _resetStringForTest();
      const now = performance.now();
      expect(pressSwing(now - 400).step, 'SETUP: the first press did not fire as step 1').toBe(1);
      expect(pressSwing(now - 20).step, 'SETUP: the second press did not fire as step 2').toBe(2);
      attackStartTime.current = clock.elapsedTime - 0.1;
      await r.step(1);
      return clock.elapsedTime - attackStartTime.current;
    };
    for (const [w, h] of [[430, 932], [1280, 800]]) {
      if (w === 1280) {
        r.three().setSize(w, h);
        await r.step(30);
      }
      const elapsed = await stepTwo();
      expect(elapsed, 'SETUP: the swing is over before the read').toBeLessThan(sweep.durationS);
      const aspect = w / h;
      const anchor = handAnchors(aspect).right;
      const fit = swingFit(sweep, anchor, aspect, REST);
      const want = swingPose(elapsed / sweep.durationS, sweep, anchor, aspect, fit, undefined, REST);
      expect(right().position.distanceTo(want.position), `aspect ${aspect.toFixed(2)}: the hand is not on step 2's fitted sweep`).toBeLessThan(0.012);
    }
  });

  it('at rest, the held item returns to the pose of what is mounted: the wand\'s, or an equipped sword\'s', async () => {
    const saved = useGameStore.getState().equipment;
    try {
      for (const [weapon, want] of [[null, HELD_REST.wand], ['Iron Sword', HELD_REST.weapon]]) {
        useGameStore.setState({ equipment: { ...saved, weapon } });
        r = await mountR3F(<StableMagicHands selectedBlock={null} attackType={null} attackStartTime={{ current: 0 }} />);
        const held = [];
        r.three().scene.traverse((o) => { if (o.userData.rest) held.push(o); });
        expect(held.length, `SETUP: ${weapon ?? 'the wand'}: one held group must be mounted`).toBe(1);
        expect(held[0].userData.rest, `${weapon ?? 'the wand'}: the mounted group names the wrong rest pose`).toBe(want);
        held[0].rotation.set(0.7, -0.4, 0.9);
        held[0].position.y = 0.5;
        await r.step(1);
        expect(held[0].rotation.toArray().slice(0, 3), `${weapon ?? 'the wand'}: the idle frame did not restore its rotation`).toEqual([...want.rotation]);
        expect(held[0].position.y).toBe(want.position[1]);
        await r.unmount();
        r = null;
      }
    } finally {
      useGameStore.setState({ equipment: saved });
    }
  });

  it('an equipped blade is its own forged model, never black at midnight', async () => {
    const saved = useGameStore.getState().equipment;
    try {
      for (const [weapon, model] of [['Iron Sword', 'sword-iron'], ['Diamond Sword', 'sword-diamond'], ['sword', 'sword-iron']]) {
        useGameStore.setState({ equipment: { ...saved, weapon } });
        r = await mountR3F(<StableMagicHands selectedBlock={null} attackType={null} attackStartTime={{ current: 0 }} />);
        const mesh = await whenLoaded(() => r.three().scene.getObjectByName(model), () => r.step(1));
        expect(mesh, `${weapon} is not drawn as ${model}`).toBeTruthy();
        expect(mesh.material.userData.valueFloor?.value, `${weapon} reads near black at night without a value floor`).toBeGreaterThan(0.1);
        await r.unmount();
        r = null;
      }
    } finally {
      useGameStore.setState({ equipment: saved });
    }
  });

  it('a pair of knives is one in each fist, and the left one takes the string\'s second cut', async () => {
    const saved = useGameStore.getState().equipment;
    try {
      useGameStore.setState({ equipment: { ...saved, weapon: 'Twin Knives' } });
      const attackStartTime = { current: 0 };
      r = await mountR3F(<StableMagicHands selectedBlock={1} attackType="melee" attackStartTime={attackStartTime} />, { width: 1280, height: 800 });
      const hands = () => findHands(r.three().scene);
      const knives = () => hands().map((h) => h.getObjectByName('twin-knives'));
      expect(await whenLoaded(() => knives().every(Boolean), () => r.step(1)), 'SETUP: the knives have not loaded').toBe(true);
      knives()[1].updateWorldMatrix(true, false);
      expect(knives()[1].matrixWorld.determinant(), 'the left knife is not the right one in a mirror').toBeLessThan(0);
      await r.step(30);
      const clock = r.three().clock;
      const reach = async (step) => {
        _resetStringForTest();
        const now = performance.now();
        if (step === 2) pressSwing(now - 400);
        expect(pressSwing(now - 20).step, 'SETUP').toBe(step);
        const from = hands().map((h) => h.position.clone());
        attackStartTime.current = clock.elapsedTime - 0.07;
        await r.step(1);
        return hands().map((h, i) => h.position.distanceTo(from[i]));
      };
      const [r1, l1] = await reach(1);
      expect(r1, 'step 1 is the right hand\'s').toBeGreaterThan(l1);
      attackStartTime.current = 0;
      _resetStringForTest();
      await r.step(60);
      const [r2, l2] = await reach(2);
      expect(l2, 'step 2 is the left hand\'s').toBeGreaterThan(r2);
    } finally {
      useGameStore.setState({ equipment: saved });
    }
  });

  it('at full charge the right fist sits at chargePose\'s fitted pose', async () => {
    r = await mountR3F(<StableMagicHands selectedBlock={null} attackType={null} attackStartTime={{ current: 0 }} />, { width: 820, height: 1180 });
    pressHeavy(performance.now() - 10 * (HEAVY_HOLD_MS + HEAVY_CHARGE_MS), 'mouse');
    await r.step(1);
    const right = findHands(r.three().scene).find((h) => h.children.some((c) => c.userData.rest));
    const aspect = 820 / 1180;
    const anchor = handAnchors(aspect).right;
    const want = chargePose(1, anchor, aspect, chargeFit(anchor, aspect, REST), undefined, REST);
    expect(right.position.distanceTo(want.position), 'the hand is not at the fitted charge').toBeLessThan(0.007);
    expect(right.rotation.x).toBeCloseTo(want.rotation[0], 6);
    expect(anchor.z - right.position.z, 'SETUP: the charge did not move the hand').toBeLessThan(-0.02);
  });

  it('the cast pushes the wand hand toward the target on the cast\'s own clock, the same at any time of day', async () => {
    const attackStartTime = { current: 0 };
    r = await mountR3F(<StableMagicHands selectedBlock={null} attackType="spell" attackStartTime={attackStartTime} />, { width: 820, height: 1180 });
    const right = () => findHands(r.three().scene).find((h) => h.children.some((c) => c.userData.rest));
    const aspect = 820 / 1180;
    const anchor = handAnchors(aspect).right;
    const want = castPose(0.5, anchor, aspect, undefined, REST);
    const seen = [];
    // Two casts started at different points of the session's clock (0.5 s and 1.3 s in), each read at its midpoint.
    for (const warm of [30, 48]) {
      await r.step(warm);
      const clock = r.three().clock;
      attackStartTime.current = clock.elapsedTime - CAST_MID_S + 1 / 60;
      await r.step(1);
      expect(clock.elapsedTime - attackStartTime.current, 'SETUP: not read at the cast\'s midpoint').toBeCloseTo(CAST_MID_S, 6);
      seen.push(right().position.clone());
      expect(right().position.distanceTo(want.position), `the cast at ${clock.elapsedTime.toFixed(2)} s is not at its pushed peak`).toBeLessThan(0.016);
      expect(right().rotation.x, 'the wand did not tip forward').toBeCloseTo(want.rotation[0], 1);
      // Read against the authored tip, not castPose's own output, so a pose that drops the tip cannot pass by agreeing.
      expect(REST[0] - right().rotation.x, 'the wrist did not tip the wand forward at the cast\'s peak').toBeGreaterThan(CAST.tipX * 0.9);
    }
    expect(anchor.z - want.position.z, 'SETUP: the peak must push the hand away from the camera').toBeGreaterThan(0.1);
    expect(fistShareInFrame(want.position, want.rotation, aspect), 'the pushed fist leaves the portrait frame').toBeGreaterThanOrEqual(
      Math.min(FIST_SHARE_MIN, fistShareInFrame(anchor, REST, aspect)));
  });

  it('a lookbook still holds each pose in place of the clock: step 2, the cast with its orb, the full charge, then rest', async () => {
    const win = { location: { search: '?lookbook=1' } };
    installLookbookSeam(win, { store: useGameStore, setActive: () => {}, getActive: () => true, cycleOf: () => 0, glInfo: () => null, contextLosses: () => 0 });
    const seam = win.__craftyLookbook;
    try {
      r = await mountR3F(<StableMagicHands selectedBlock={null} attackType={null} attackStartTime={{ current: 0 }} />, { width: 820, height: 1180 });
      await r.step(2);
      const right = () => findHands(r.three().scene).find((h) => h.children.some((c) => c.userData.rest));
      const orbs = () => { const o = []; r.three().scene.traverse((m) => { if (m.isMesh && m.geometry?.type === 'SphereGeometry' && m.geometry.parameters.radius === 0.07) o.push(m); }); return o; };
      const aspect = 820 / 1180;
      const anchor = handAnchors(aspect).right;
      expect(right().position.distanceTo(anchor), 'SETUP: no attack, the hand rests at its anchor').toBeLessThan(1e-9);
      expect(orbs().length, 'SETUP: no cast, no orb').toBe(0);

      const sweep = slashSweep(2);
      await act(async () => { seam.handPose({ kind: 'swing', step: 2, t: 0.5 }); });
      await r.step(1);
      const want = swingPose(0.5, sweep, anchor, aspect, swingFit(sweep, anchor, aspect, REST), undefined, REST);
      expect(right().position.distanceTo(want.position), 'the held swing is not step 2 at its apex').toBeLessThan(0.012);

      await act(async () => { seam.handPose({ kind: 'cast', t: 0.5 }); });
      await r.step(1);
      expect(orbs().length, 'the held cast shows no orb in the left hand').toBe(1);
      expect(right().position.distanceTo(castPose(0.5, anchor, aspect, undefined, REST).position), 'the held cast is not at its peak').toBeLessThan(0.016);

      await act(async () => { seam.handPose({ kind: 'charge', level: 1 }); });
      await r.step(1);
      const charged = chargePose(1, anchor, aspect, chargeFit(anchor, aspect, REST), undefined, REST);
      expect(right().position.distanceTo(charged.position), 'the held charge is not the full charge').toBeLessThan(0.007);
      expect(orbs().length, 'the orb outlived the cast').toBe(0);

      await act(async () => { seam.handPose(null); });
      await r.step(1);
      expect(right().position.distanceTo(anchor), 'released, the hand did not return to rest').toBeLessThan(1e-9);
    } finally {
      _resetLookbookForTest();
    }
  });
});
