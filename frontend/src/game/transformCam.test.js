import { describe, it, expect } from 'vitest';
import { TRANSFORM_CAM_SEC, transformCamEnvelope, transformCamPose, advanceTransformCam, heldBlend, heldPose, revealPullIn, sweepStart, REVEAL_CLEARANCE_M, REVEAL_TOP,
  BOOM_DIST_M, BOOM_AIM_Y, BOOM_WALL_GAP_M, RETURN_SEC } from './transformCam.js';
import { cutTransformCam } from './formRefusal.js';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.js';
import { BEAST_FORMS, BASE_CAPSULE } from './beasts.js';

// S2-B1-M7a: the third-person transform-cam is PURE geometry+timing -> the pull-back/return envelope
// and the FPV<->TPV blended pose are unit-testable. Components owns the ref-timer + applies the pose.

describe('transformCamEnvelope (pull-back -> hold -> return)', () => {
  it('starts and ends at 0 (full FPV at both ends), peaks at 1 mid-window (the reveal hold)', () => {
    expect(transformCamEnvelope(0)).toBe(0);
    expect(transformCamEnvelope(1)).toBe(0);
    expect(transformCamEnvelope(0.5)).toBe(1);
  });
  it('clamps out-of-range progress', () => {
    expect(transformCamEnvelope(-1)).toBe(0);
    expect(transformCamEnvelope(2)).toBe(0);
  });
  it('rises monotonically over the pull-back, falls monotonically over the return', () => {
    expect(transformCamEnvelope(0.1)).toBeGreaterThan(transformCamEnvelope(0.05));
    expect(transformCamEnvelope(0.25)).toBeGreaterThan(transformCamEnvelope(0.1));
    expect(transformCamEnvelope(0.85)).toBeLessThan(transformCamEnvelope(0.78));
    expect(transformCamEnvelope(0.99)).toBeLessThan(transformCamEnvelope(0.85));
  });
});

describe('transformCamPose (FPV f=0 identity -> third-person f=1)', () => {
  const playerPos = [10, 50, -20];
  const forward = [0, 0, 1]; // facing +Z

  it('opens and closes at the first-person eye (body + EYE_HEIGHT_M, the follow camera\'s), so a roar does not pop the view', () => {
    const eye = 50 + EYE_HEIGHT_M;
    for (const p of [0, 1]) {
      const { position, lookAt } = transformCamPose(playerPos, forward, p);
      expect(position, `progress ${p}: the reveal camera is not at the eye`).toEqual([10, eye, -20]);
      expect(lookAt, `progress ${p}`).toEqual([10, eye, -19]); // eye + forward
    }
  });

  it('at the reveal hold (progress 0.5) the camera is BEHIND (-forward) + ABOVE, looking at mid-body', () => {
    const { position, lookAt } = transformCamPose(playerPos, forward, 0.5);
    // behind: forward is +Z, so the camera sits at -Z (z decreases by MAX_DIST 4.5)
    expect(position[2]).toBeLessThan(playerPos[2]);
    expect(position[0]).toBe(10);                  // no x offset (forward has no x)
    expect(position[1]).toBeGreaterThan(50 + 0.9); // risen above the top of the 1.8 m capsule (centre + 0.9)
    // looks at the player's mid-body
    expect(lookAt).toEqual([10, 50.6, -20]);
  });

  it('the camera is always strictly BEHIND the player for f>0 (dot(camera-player, forward) < 0)', () => {
    for (const p of [0.15, 0.3, 0.5, 0.85]) {
      const { position } = transformCamPose(playerPos, forward, p);
      const behind = (position[0] - playerPos[0]) * forward[0] + (position[2] - playerPos[2]) * forward[2];
      expect(behind).toBeLessThan(0);
    }
  });

  it('respects an arbitrary facing direction (camera sits opposite the forward vector)', () => {
    const fwd = [1, 0, 0]; // facing +X
    const { position } = transformCamPose(playerPos, fwd, 0.5);
    expect(position[0]).toBeLessThan(playerPos[0]); // behind along -X
    expect(position[2]).toBe(-20);                  // no z offset
  });

  it('TRANSFORM_CAM_SEC is a sane positive window', () => {
    expect(TRANSFORM_CAM_SEC).toBeGreaterThan(0.5);
    expect(TRANSFORM_CAM_SEC).toBeLessThan(3);
  });
});

describe('the held view (W3-A B1): a form is held in third person, then returns to the eye', () => {
  const start = () => ({ active: true, t: 0, fwd: [0, 0, -1], phase: 'reveal', back: 0 });
  const run = (tc, seconds, holding, dt = 1 / 60) => { for (let s = 0; s < seconds - 1e-9; s += dt) advanceTransformCam(tc, dt, holding); return tc; };

  it('holds at the reveal\'s top while a form is charging or worn, and stays held however long the form lasts', () => {
    const tc = run(start(), 0.5, true);
    expect(tc.phase).toBe('held');
    expect(tc.t).toBeCloseTo(REVEAL_TOP * TRANSFORM_CAM_SEC, 9);
    run(tc, 30, true);
    expect(tc.active && tc.phase === 'held' && heldBlend(tc) === 1).toBe(true);
  });

  it('returns to the eye in RETURN_SEC once the form ends, easing the blend from 1 to 0', () => {
    const tc = run(start(), 0.5, true);
    advanceTransformCam(tc, 1 / 60, false);
    expect(tc.phase).toBe('return');
    const mid = run(tc, RETURN_SEC / 2, false);
    expect(heldBlend(mid)).toBeGreaterThan(0);
    expect(heldBlend(mid)).toBeLessThan(1);
    run(tc, RETURN_SEC, false);
    expect(tc.active).toBe(false);
    expect(heldBlend(tc)).toBeNull();
  });

  it('a reveal that is not holding at its top (a charge let go) plays its own window and ends, as before', () => {
    const tc = run(start(), TRANSFORM_CAM_SEC + 0.05, false);
    expect(tc.active).toBe(false);
    expect(tc.phase).toBe('reveal');
  });

  it('a cut while held returns from the held view; a cut in the reveal jumps to the reveal\'s return', () => {
    const held = run(start(), 0.5, true);
    cutTransformCam(held);
    expect(held.phase).toBe('return');
    const early = run(start(), 0.1, true);
    cutTransformCam(early);
    expect(early.phase).toBe('reveal');
    expect(early.t).toBeCloseTo(0.78 * TRANSFORM_CAM_SEC, 9);
  });

  const eye = { x: 1, y: 2, z: 3 };
  const aim = { x: 1, y: 1.93, z: 3 };
  const dir = { x: 0, y: -Math.sin(0.3), z: -Math.cos(0.3) }; // looking north (-Z), pitched down

  it('f = 0 is exactly the eye', () => {
    expect(heldPose(eye, aim, dir, 0, null, {})).toEqual(eye);
  });

  it('f = 1 is BOOM_DIST_M back along the view from the aim, and carries the camera\'s yaw', () => {
    const p = heldPose(eye, aim, dir, 1, null, {});
    expect(Math.hypot(p.x - aim.x, p.y - aim.y, p.z - aim.z)).toBeCloseTo(BOOM_DIST_M, 9);
    expect(p.z).toBeGreaterThan(aim.z); // behind a player looking north
    const east = { x: Math.cos(0.3), y: -Math.sin(0.3), z: 0 };
    const q = heldPose(eye, aim, east, 1, null, {});
    expect(q.x).toBeLessThan(aim.x); // turned east, the boom swings west
    expect(q.z).toBeCloseTo(aim.z, 9);
  });

  it('a wall nearer than the boom pulls it in to BOOM_WALL_GAP_M short of the wall, never past the aim', () => {
    const p = heldPose(eye, aim, dir, 1, 2, {});
    expect(Math.hypot(p.x - aim.x, p.y - aim.y, p.z - aim.z)).toBeCloseTo(2 - BOOM_WALL_GAP_M, 9);
    const q = heldPose(eye, aim, dir, 1, 0.1, {});
    expect(q).toEqual({ x: aim.x, y: aim.y, z: aim.z });
    const far = heldPose(eye, aim, dir, 1, 50, {});
    expect(Math.hypot(far.x - aim.x, far.y - aim.y, far.z - aim.z)).toBeCloseTo(BOOM_DIST_M, 9);
  });

  it('the boom at the reveal\'s top pose is the reveal\'s own camera, so the hand-over does not jump', () => {
    const body = [0, 10, 0];
    const fwd = [0, 0, -1];
    const top = transformCamPose(body, fwd, REVEAL_TOP);
    const [px, py, pz] = top.position;
    const [lx, ly, lz] = top.lookAt;
    const len = Math.hypot(lx - px, ly - py, lz - pz);
    const d = { x: (lx - px) / len, y: (ly - py) / len, z: (lz - pz) / len };
    const p = heldPose({ x: 0, y: 10 + EYE_HEIGHT_M, z: 0 }, { x: 0, y: 10 + BOOM_AIM_Y, z: 0 }, d, 1, null, {});
    expect(p.x).toBeCloseTo(px, 9);
    expect(p.y).toBeCloseTo(py, 9);
    expect(p.z).toBeCloseTo(pz, 9);
  });
});

// THE REVEAL STOPS SHORT OF ROCK (AUDIT:critic:camera-in-solid-class). A census of the reveal's poses in a tunnel, under
// an overhang and with a cliff behind: the room comes from a ball of REVEAL_CLEARANCE_M swept from the eye to each pose
// against the rock's blocks, as the Player's loop sweeps it (a ray against each block grown by the radius, which meets
// it no later than the ball does), and no placed camera may stand inside rock or nearer it than the clearance.
describe('the reveal stops short of rock', () => {
  // Blocks as [minX, minY, minZ, maxX, maxY, maxZ]; the player stands at the origin, eye EYE_HEIGHT_M up.
  const PLACES = {
    tunnel: [[-1.5, -1, -30, -1, 5, 30], [1, -1, -30, 1.5, 5, 30], [-1.5, 2.6, -30, 1.5, 4, 30]],
    overhang: [[-6, 2.4, -6, 6, 4, 6]],
    cliff: [[-10, -1, 1.2, 10, 20, 8], [-10, -1, -8, 10, 20, -1.6]],
  };
  const inside = (b, p, pad = 0) => p.x > b[0] - pad && p.x < b[3] + pad && p.y > b[1] - pad && p.y < b[4] + pad
    && p.z > b[2] - pad && p.z < b[5] + pad;
  // How far the ball goes from the eye toward `to` before it meets a block (the slab method on the grown block), or null.
  const sweepRoom = (blocks, eye, to) => {
    const g = REVEAL_CLEARANCE_M;
    const d = [to[0] - eye.x, to[1] - eye.y, to[2] - eye.z];
    const len = Math.hypot(...d);
    const o = [eye.x, eye.y, eye.z];
    let best = null;
    for (const b of blocks) {
      let t0 = 0, t1 = len;
      for (let a = 0; a < 3; a++) {
        const lo = b[a] - g, hi = b[a + 3] + g, u = d[a] / len;
        if (Math.abs(u) < 1e-12) { if (o[a] <= lo || o[a] >= hi) { t0 = Infinity; break; } continue; }
        let ta = (lo - o[a]) / u, tb = (hi - o[a]) / u;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      }
      if (t0 <= t1 && (best === null || t0 < best)) best = t0;
    }
    return best;
  };

  it('in a tunnel, under an overhang and with a cliff behind, no reveal pose stands in rock or within the clearance of it', () => {
    const eye = { x: 0, y: EYE_HEIGHT_M, z: 0 };
    let poses = 0, rawInRock = 0;
    const bad = [];
    for (const [name, blocks] of Object.entries(PLACES)) {
      expect(blocks.some((b) => inside(b, eye, REVEAL_CLEARANCE_M)), `SETUP: the eye is within the clearance at ${name}`).toBe(false);
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const fwd = [Math.sin(a), 0, Math.cos(a)];
        for (let p = 0; p <= 1.0001; p += 0.05) {
          const pose = transformCamPose([0, 0, 0], fwd, p).position;
          const raw = { x: pose[0], y: pose[1], z: pose[2] };
          if (blocks.some((b) => inside(b, raw))) rawInRock += 1;
          const at = revealPullIn(eye, pose, sweepRoom(blocks, eye, pose), {});
          poses += 1;
          if (blocks.some((b) => inside(b, at, REVEAL_CLEARANCE_M - 1e-6)) && bad.length < 6) bad.push({ name, a: +a.toFixed(2), p: +p.toFixed(2), at });
        }
      }
    }
    expect(bad, `the reveal placed the camera in rock or within the clearance of it: ${JSON.stringify(bad)}`).toEqual([]);
    expect(poses, 'SETUP: too few poses').toBeGreaterThan(900);
    expect(rawInRock, 'SETUP: no raw reveal pose stood in rock, so nothing was pulled in').toBeGreaterThan(100);
  });

  it('in open air the reveal is the pose itself, and no room keeps the camera at the eye', () => {
    const eye = { x: 1, y: 2, z: 3 };
    const pose = [4, 5, -1];
    expect(revealPullIn(eye, pose, null, {})).toEqual({ x: 4, y: 5, z: -1 });
    expect(revealPullIn(eye, pose, 50, {})).toEqual({ x: 4, y: 5, z: -1 });
    expect(revealPullIn(eye, pose, 0, {})).toEqual({ x: 1, y: 2, z: 3 });
    const mid = revealPullIn(eye, pose, 3, {});
    expect(Math.hypot(mid.x - 1, mid.y - 2, mid.z - 3)).toBeCloseTo(3, 9);
  });
});

describe('the camera sweep starts inside the body', () => {
  it('for every form, from the boom\'s aim and from the eye, the swept ball lies inside the capsule, so it starts clear of rock', () => {
    const shapes = [['base', BASE_CAPSULE], ...Object.entries(BEAST_FORMS)];
    let lowered = 0;
    for (const [name, cap] of shapes) {
      const top = cap.halfHeight + cap.radius;
      for (const y of [BOOM_AIM_Y, EYE_HEIGHT_M]) {
        const s = sweepStart({ x: 1, y: 10 + y, z: 2 }, 10, top, { x: 0, y: 0, z: 0 });
        expect(s.y + REVEAL_CLEARANCE_M, `${name} from ${y} m: the ball's top passes the capsule's`).toBeLessThanOrEqual(10 + top + 1e-9);
        expect(s.y, `${name} from ${y} m: lowered further than the capsule needs`).toBe(Math.min(10 + y, 10 + top - REVEAL_CLEARANCE_M));
        expect([s.x, s.z]).toEqual([1, 2]);
        if (s.y < 10 + y) lowered++;
      }
    }
    // The comet's capsule (top 0.72 m) is the one whose aim and eye stand too high.
    expect(lowered, 'SETUP: no form needed the start lowered').toBeGreaterThan(0);
  });
});
