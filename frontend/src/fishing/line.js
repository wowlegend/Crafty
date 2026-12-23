// line.js: one cast, from the flick of the rod to the fish in the hand. Pure, stepped on the world's clock.
//
//   out    the float flies to the water
//   wait   it rides the waves; a fish noses it, once or twice, and then takes it
//   bite   the float goes under: press now
//   fight  hold to reel, let go when it runs: a line held against a run tightens until it parts
//   land   the fish comes out of the water to the hand
//   done   over; `end` says how: 'caught', 'away' (missed or spat), 'snapped', 'in' (reeled in empty)
export const CAST = Object.freeze({
  speed: 17,          // m/s the float flies
  biteS: 1.15,        // how long the float stays under
  reel: 3.1,          // m/s with a tired fish
  reelRun: 0.5,       // m/s against a run
  run: 3.6,           // m/s a fish of pull 1 takes line at when nobody holds it
  tight: 1.15,        // share of the line's strength a second a run of pull 1 takes
  steady: 0.1,        // and a tired fish, held
  ease: 0.95,         // given back a second when let go
  landAt: 2.2,        // metres from the player at which it is beaten
  landS: 0.85,
  farthest: 26,       // metres: it has taken all the line
});
/** A line on the Tidewyrm: it is hooked far out, fought across more water, and never comes to the hand. */
export const WYRM = Object.freeze({ hookedAt: 25, farthest: 46, landAt: 12, landS: 3.4, rearS: 1.5, reel: 4.6 });


/** A cast to a float `dist` metres off, with what will take it already on its way. `roll()` is 0 to 1. */
export function cast(dist, prey, roll) {
  const nibbles = [];
  let t = 1.2 + 2.2 * roll();
  const teases = Math.floor(roll() * 2.99);
  for (let i = 0; i < teases; i++) { nibbles.push(t); t += 0.9 + 1.5 * roll(); }
  return {
    phase: 'out', t: 0, eta: Math.max(0.35, dist / CAST.speed), dist, cast: dist, prey, nibbles, biteAt: t + 0.4 + 1.4 * roll(),
    tension: 0, rear: 0, pullOut: 0, running: false, left: 0, runs: prey.fish?.stamina ?? 0, sway: roll() * 6.28, dip: 0, end: null, second: true,
  };
}

const LATE_S = 0.7;

const to = (c, phase) => { c.phase = phase; c.t = 0; };
const over = (c, end) => { to(c, 'done'); c.end = end; };

function startRun(c, roll) {
  c.running = true;
  c.left = 0.6 + (0.6 + 0.9 * roll()) * (c.prey.fish?.pull ?? 0);
}

/** The rod's button pressed. Returns what it did: 'hooked', 'in', or null. */
export function pressLine(c, roll) {
  if (c.phase === 'bite') {
    if (c.prey.flotsam) { to(c, 'fight'); c.runs = 0; return 'hooked'; }
    to(c, 'fight');
    if (c.prey.monster) c.pullOut = WYRM.hookedAt;
    startRun(c, roll);
    return 'hooked';
  }
  if (c.phase === 'wait') {
    // Struck at a nibble, or a moment after the bite was missed: the line stays in for the next.
    if (c.dip > 0 || (!c.second && c.t < LATE_S)) return null;
    over(c, 'in');
    return 'in';
  }
  return null;
}

/** `dt` seconds on, `held` the button down. Returns what just happened: 'splash', 'nibble', 'bite', 'away', 'run', 'tired', 'snapped', 'land', 'caught', the Tidewyrm's 'rear' and 'slam', or null. */
export function stepLine(c, held, dt, roll) {
  c.t += dt;
  c.dip = Math.max(0, c.dip - dt * 4);
  if (c.phase === 'out') {
    if (c.t < c.eta) return null;
    to(c, 'wait');
    return 'splash';
  }
  if (c.phase === 'wait') {
    if (c.nibbles.length && c.t >= c.nibbles[0]) { c.nibbles.shift(); c.dip = 1; return 'nibble'; }
    if (c.t < c.biteAt) return null;
    to(c, 'bite');
    return 'bite';
  }
  if (c.phase === 'bite') {
    if (c.t < CAST.biteS) return null;
    if (!c.second) { over(c, 'away'); return 'away'; }
    // Missed once: it comes back for the bait.
    c.second = false;
    to(c, 'wait');
    c.nibbles = [];
    c.biteAt = 1.4 + 1.6 * roll();
    return 'nibble';
  }
  if (c.phase === 'fight') {
    const pull = c.prey.fish?.pull ?? 0, wyrm = !!c.prey.monster;
    let said = null;
    if (c.pullOut) { // it goes, and the line with it
      c.dist = Math.min(c.pullOut, c.dist + 15 * dt);
      if (c.dist >= c.pullOut) c.pullOut = 0;
      return null;
    }
    if (c.rear > 0) { // out of the water over its angler: nothing gives until it comes down
      c.rear -= dt;
      if (!held) c.tension = Math.max(0, c.tension - CAST.ease * dt);
      if (c.rear > 0) return null;
      c.rear = 0;
      return 'slam';
    }
    if (c.running) {
      c.left -= dt;
      if (c.left <= 0) { c.running = false; c.runs -= 1; c.left = 1.3 + 1.2 * roll(); said = 'tired'; if (wyrm) { c.rear = WYRM.rearS; said = 'rear'; } }
    } else if (c.runs > 0) {
      c.left -= dt;
      if (c.left <= 0) { startRun(c, roll); said = 'run'; }
    }
    c.sway += dt * (c.running ? 2.6 : 1);
    if (held) {
      c.dist -= (c.running ? CAST.reelRun : wyrm ? WYRM.reel : CAST.reel) * dt;
      c.tension += (c.running ? CAST.tight * (0.3 + 0.7 * pull) : CAST.steady) * dt;
    } else {
      c.dist += (c.running ? CAST.run * pull : 0) * dt;
      c.tension = Math.max(0, c.tension - CAST.ease * dt);
    }
    if (c.tension >= 1 || c.dist > (wyrm ? WYRM.farthest : CAST.farthest)) { over(c, 'snapped'); return 'snapped'; }
    const landAt = wyrm ? WYRM.landAt : CAST.landAt;
    if (c.dist <= landAt) { c.dist = landAt; to(c, 'land'); return 'land'; }
    return said;
  }
  if (c.phase === 'land' && c.t >= (c.prey.monster ? WYRM.landS : CAST.landS)) { over(c, 'caught'); return 'caught'; }
  return null;
}
