// line.ts: one cast, from the flick of the rod to the fish in the hand. Pure, stepped on the world's clock.
//
//   out    the float flies to the water
//   wait   it rides the waves; a fish noses it, once or twice, and then takes it
//   bite   the float goes under: press now
//   fight  hold to reel, let go when it runs: a line held against a run tightens until it parts
//   land   the fish comes out of the water to the hand
//   done   over; `end` says how: 'caught', 'away' (missed or spat), 'snapped', 'in' (reeled in empty)
import type { Catch } from './fish.ts';

export const CAST = {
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
} as const;
/** A line on the Tidewyrm: it is hooked far out, fought across more water, and never comes to the hand. */
export const WYRM = { hookedAt: 25, farthest: 46, landAt: 12, landS: 3.4, rearS: 1.5, reel: 2.5 } as const;

export type Phase = 'out' | 'wait' | 'bite' | 'fight' | 'land' | 'done';
/** What just happened on the line; the Tidewyrm's are 'rear' and 'slam'. */
export type LineWord = 'splash' | 'nibble' | 'bite' | 'away' | 'run' | 'tired' | 'snapped' | 'land' | 'caught' | 'rear' | 'slam';
type Prey = Pick<Catch, 'fish' | 'flotsam' | 'monster'>;
export interface Cast<P extends Prey = Catch> {
  phase: Phase;
  /** Seconds in this phase; and of the float's flight. */
  t: number;
  eta: number;
  /** Metres of line out, and as it was cast. */
  dist: number;
  cast: number;
  /** What will take it. */
  prey: P;
  /** Seconds of the wait at which it is nosed, and at which it is taken. */
  nibbles: number[];
  biteAt: number;
  /** The line's strain, 1 where it parts. */
  tension: number;
  /** Seconds the Tidewyrm stays reared; metres it takes the line out to once hooked, 0 when it has. */
  rear: number;
  pullOut: number;
  /** The fish runs; seconds left of this run or this rest; runs left in it. */
  running: boolean;
  left: number;
  runs: number;
  sway: number;
  /** The float's nod at a nibble, 0 to 1. */
  dip: number;
  end: 'caught' | 'away' | 'snapped' | 'in' | null;
  /** A missed bite comes back once. */
  second: boolean;
}
/** What the Tidewyrm on a line is about, as a number: friends are told it (net/ways.ts). It swims, runs, is still on its way out, stands over its angler,
 *  comes down on them, or is beaten. */
export const DOES = { swims: 0, runs: 1, goes: 2, stands: 3, falls: 4, beaten: 5 } as const;
/** It is on its way down this long before it slams, seconds. */
const FALLS_S = 0.22;
export const doesOf = (c: Pick<Cast, 'phase' | 'rear' | 'pullOut' | 'running'>) => c.phase === 'land' ? DOES.beaten : c.rear > FALLS_S ? DOES.stands : c.rear > 0 ? DOES.falls : c.pullOut ? DOES.goes : c.running ? DOES.runs : DOES.swims;
type Roll = () => number;

/** A cast to a float `dist` metres off, with what will take it already on its way. `roll()` is 0 to 1. */
export function cast<P extends Prey>(dist: number, prey: P, roll: Roll): Cast<P> {
  const nibbles: number[] = [];
  let t = 1.2 + 2.2 * roll();
  const teases = Math.floor(roll() * 2.99);
  for (let i = 0; i < teases; i++) { nibbles.push(t); t += 0.9 + 1.5 * roll(); }
  return {
    phase: 'out', t: 0, eta: Math.max(0.35, dist / CAST.speed), dist, cast: dist, prey, nibbles, biteAt: t + 0.4 + 1.4 * roll(),
    tension: 0, rear: 0, pullOut: 0, running: false, left: 0, runs: prey.fish?.stamina ?? 0, sway: roll() * 6.28, dip: 0, end: null, second: true,
  };
}

const LATE_S = 0.7;

const to = (c: Cast<Prey>, phase: Phase) => { c.phase = phase; c.t = 0; };
const over = (c: Cast<Prey>, end: Cast['end']) => { to(c, 'done'); c.end = end; };

function startRun(c: Cast<Prey>, roll: Roll) {
  c.running = true;
  c.left = 0.6 + (0.6 + 0.9 * roll()) * (c.prey.fish?.pull ?? 0);
}

/** The rod's button pressed. Returns what it did. */
export function pressLine(c: Cast<Prey>, roll: Roll): 'hooked' | 'in' | null {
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

/** `dt` seconds on, `held` the button down. Returns what just happened. */
export function stepLine(c: Cast<Prey>, held: boolean, dt: number, roll: Roll): LineWord | null {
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
    let said: LineWord | null = null;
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
