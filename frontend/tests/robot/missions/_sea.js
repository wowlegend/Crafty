// _sea.js: the ship as the robot has her: aboard, at the wheel, round the islands, and her gun laid by the view over her stern.
import { SEA_LEVEL } from '../../../src/world/oceanProfile.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function makeSailor(p, see, isles) {
  const { S, body, eyes, eye, far } = see;
  const ship = () => eyes().ship, hull = () => ship().hull();
  const steering = () => S().shipState === 'wheel';

  /** To her side from wherever she lies, by land or swimming, and to her wheel. */
  async function board() {
    for (let i = 0; i < 4 && !steering(); i++) {
      if (!S().isAlive) await p.rise();
      if (!['board', 'near'].includes(S().shipState)) await p.walk(() => hull(), { within: 7, limit: 240, reach: 6, what: 'the ship' }).catch((e) => { if (S().shipState !== 'board') throw e; });
      p.still();
      await p.until(() => S().shipState, 3, 'the ship to say she can be boarded');
      await p.talk();
      await p.until(steering, 3, 'the wheel to be in hand').catch((e) => { if (i === 3) throw e; });
    }
    await p.seconds(1);
  }

  /** The way to steer from `h` to `to`: round any island that lies between. */
  function course(h, to) {
    const dx = to.x - h.x, dz = to.z - h.z, d = Math.hypot(dx, dz) || 1;
    let best = to, near = Infinity;
    for (const i of isles()) {
      if (far(i, to) < i.r + 12) continue;
      const along = ((i.x - h.x) * dx + (i.z - h.z) * dz) / d, off = ((i.x - h.x) * dz - (i.z - h.z) * dx) / d, clear = i.r + 32;
      if (along < -4 || along > d + clear || Math.abs(off) > clear || along > near) continue;
      near = along;
      const side = off > 0 ? 1 : -1;
      // Beside it, on the side that is already nearer.
      best = { x: i.x - (dz / d) * side * (clear + 6), z: i.z + (dx / d) * side * (clear + 6) };
    }
    return best;
  }
  function steer(yaw) {
    const turn = wrap(yaw - hull().yaw);
    p.hands.move({ f: 1, s: turn > 0.06 ? -1 : turn < -0.06 ? 1 : 0 });
  }

  async function sail(to, { within = 14, limit = 260, what = 'a place at sea', done = () => false } = {}) {
    const goal = typeof to === 'function' ? to : () => to;
    let still = 0, last = hull(), back = 0;
    last = { x: last.x, z: last.z };
    for (let t = 0; t < limit; t += 0.033) {
      if (!steering()) { p.hands.rest(); await board(); }
      const h = hull(), g = goal();
      if (far(h, g) < within || done()) { p.still(); return true; }
      still = far(h, last) < 0.02 ? still + 0.033 : 0;
      last = { x: h.x, z: h.z };
      if (still > 2.5) { back = 3.5; still = 0; }
      if (back > 0) { back -= 0.033; p.hands.move({ f: -1, s: 1 }); } else { const c = course(h, g); steer(Math.atan2(-(c.x - h.x), -(c.z - h.z))); }
      await p.step();
    }
    p.still();
    const h = hull();
    return p.fail(`sailing to ${what} (${goal().x.toFixed(0)}, ${goal().z.toFixed(0)}) took over ${limit} s; she lies at ${h.x.toFixed(0)}, ${h.z.toFixed(0)}, ${far(h, goal()).toFixed(0)} m off`);
  }

  /** Turn the view one step so that the gun's mark comes down on `q` (src/ship/gun.ts aim). */
  function lay(q) {
    const h = hull(), shoulder = 4.6 * Math.min(1, innerWidth / innerHeight / 1.5);
    const from = { x: h.x + Math.sin(h.yaw) * 1.6, y: SEA_LEVEL + 8.2, z: h.z + Math.cos(h.yaw) * 1.6 };
    let d = { x: q.x - from.x, y: q.y - from.y, z: q.z - from.z };
    const flat = Math.hypot(d.x, d.z) || 1;
    d = { x: d.x + (d.z / flat) * shoulder, y: d.y, z: d.z - (d.x / flat) * shoulder };
    const n = Math.hypot(d.x, d.y, d.z), e = eye();
    return p.aim({ x: e.x + (d.x / n) * 60, y: e.y + (d.y / n) * 60, z: e.z + (d.z / n) * 60 });
  }
  /** Balls at `at` until `done()`; how many it took. */
  async function fire(at, done, { balls = 8, what = 'the mark' } = {}) {
    for (let n = 1; n <= balls; n++) {
      for (let i = 0; i < 90 && lay(at()) > 0.02; i++) await p.step();
      p.hands.primary(true); await p.step(2); p.hands.primary(false);
      for (let i = 0; i < 80 && !done(); i++) { lay(at()); await p.step(); }
      if (done()) return n;
    }
    return p.fail(`${balls} balls from ${far(hull(), at()).toFixed(0)} m and ${what} was not hit`);
  }

  /** Off the wheel, over the rail and up the beach. */
  async function ashore(shore, what) {
    p.still();
    for (let i = 0; i < 200 && Math.hypot(hull().vx, hull().vz) > 1; i++) await p.step();
    if (steering()) await p.talk();
    await p.until(() => !steering(), 3, 'the wheel to be let go');
    await p.walk(shore, { within: 2.5, limit: 90, reach: 6, what });
    if (ship().aboard()) p.fail(`walked to ${what} and still stands on the ship`);
  }
  return { board, sail, steer, lay, fire, ashore, steering, hull };
}
