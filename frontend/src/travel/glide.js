// glide.js: how the kite flies. Pure: no three, no store, no Rapier; travel.js feeds it the frame and moves the body.
//
// Speed and height are one purse. The path follows the player's gaze: look level and it sails down gently; look down and
// it dives, trading height for speed; look up and it spends the speed above a cruise to climb back. Drag always takes a
// little, so no string of dives and climbs ends higher than it began; only rising air (updrafts.js) gives height away.
// Forward is always on. A look round is not a dive: the gaze is free inside LOOK_FREE_DOWN and LOOK_FREE_UP.

export const GLIDE = Object.freeze({
  cruise: 19,       // m/s the kite settles at, a third over the 14 m/s walk
  trim: -0.115,     // rad below level at cruise: 2.2 m/s down, about 8.6 m forward for each metre of height
  pull: 16,         // m/s^2 a dive gives and a climb takes, along the path
  top: 38,          // m/s, the fastest a dive gets
  brakeSpeed: 9,    // m/s held back (S): slow and nearly level, for setting down on a small roof
  opening: 11,      // m/s, the least a kite opens at, from a standing jump
  turnRate: 2.1,    // rad/s, the hardest turn
  strafe: 0.65,     // rad the path leans off the gaze while A or D is held
});
// Drag at cruise eats exactly the trim's pull. It grows slower than the square of the speed, so a dive's speed carries.
const TRIM_PULL = GLIDE.pull * Math.sin(-GLIDE.trim);
const drag = (speed) => TRIM_PULL * Math.pow(speed / GLIDE.cruise, 1.25);
const LOOK_FREE_DOWN = 0.32;
const LOOK_FREE_UP = 0.12;
const DIVE_MAX = 1.12; // rad below level
const CLIMB_MAX = 0.75; // rad above
const SPARE_FULL = 8; // m/s over cruise at which the whole of a climb is allowed
const STEP = 1 / 60;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
/** `a` as the nearest equal angle to 0. */
export const wrapAngle = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/** Forward on the ground plane for a yaw, three's way: yaw 0 looks down -z. */
export const yawForward = (yaw) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });

/**
 * A kite opened at velocity (vx, vy, vz) while looking along `yaw`: { speed, path, heading, bank, rise, t }. A long fall
 * is not lost: most of it comes out as speed, so opening late swoops.
 */
export function openGlide(vx, vy, vz, yaw) {
  const flat = Math.hypot(vx, vz);
  const speed = clamp(Math.sqrt(flat * flat + 0.6 * vy * vy), GLIDE.opening, GLIDE.top);
  const heading = flat > 3 ? Math.atan2(-vx, -vz) : yaw;
  return { speed, path: clamp(Math.atan2(vy, Math.max(flat, 4)), -1.3, 0.5), heading, bank: 0, rise: 0, t: 0 };
}

/** The path the gaze asks for, radians above level. `spare` (0 to 1) is how much climb the speed can pay for. */
export function pathFor(pitch, spare) {
  if (pitch < -LOOK_FREE_DOWN) return Math.max(-DIVE_MAX, GLIDE.trim + (pitch + LOOK_FREE_DOWN) * 1.15);
  if (pitch > LOOK_FREE_UP) return GLIDE.trim + Math.min(CLIMB_MAX - GLIDE.trim, (pitch - LOOK_FREE_UP) * 1.2) * spare;
  return GLIDE.trim;
}

/**
 * Fly `g` (mutated) for `dt` seconds. `c` is { yaw, pitch, left, right, back, updraft }: the gaze, the keys and the air's
 * own climb in m/s where the player is. Returns g.
 */
export function stepGlide(g, c, dt) {
  for (let left = dt; left > 1e-6; left -= STEP) {
    const h = Math.min(left, STEP);
    g.t += h;
    const lean = ((c.left ? 1 : 0) - (c.right ? 1 : 0)) * GLIDE.strafe;
    const turn = clamp(wrapAngle(c.yaw + lean - g.heading) * 3.4, -GLIDE.turnRate, GLIDE.turnRate);
    g.heading = wrapAngle(g.heading + turn * h);
    g.bank += (turn / GLIDE.turnRate - g.bank) * (1 - Math.exp(-6 * h));

    const spare = clamp((g.speed - GLIDE.cruise) / SPARE_FULL, 0, 1);
    let want = pathFor(c.pitch, spare);
    if (c.back) want = Math.max(want, -0.17);
    // The first half second bites harder, so a kite opened out of a long fall pulls out in a few metres.
    g.path += (want - g.path) * (1 - Math.exp(-(g.t < 0.5 ? 7 : 3.6) * h));

    let a = -GLIDE.pull * Math.sin(g.path) - drag(g.speed);
    if (c.back) a -= 1.6 * Math.max(0, g.speed - GLIDE.brakeSpeed);
    else if (g.speed < GLIDE.cruise) a += 3; // a slow kite gathers way by itself; below cruise it cannot climb, so this buys no height
    g.speed = clamp(g.speed + a * h, 5, GLIDE.top);

    g.rise += ((c.updraft || 0) - g.rise) * (1 - Math.exp(-2.6 * h));
  }
  return g;
}

/** The velocity of `g`, m/s, into `out`. */
export function glideVelocity(g, out) {
  const flat = Math.cos(g.path) * g.speed;
  out.x = -Math.sin(g.heading) * flat;
  out.y = Math.sin(g.path) * g.speed + g.rise;
  out.z = -Math.cos(g.heading) * flat;
  return out;
}
