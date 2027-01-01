// turns.ts: the game goes on getting ready for some twenty seconds after it is first seen, and a frame that meets three
// pieces of that at once stands still. So each piece waits for its turn here: a few small ones to a frame or one that is not, after that frame is drawn.
//   turn    what is wanted as soon as it can be: a body, the hands. On the title nobody waits: it answers at once. From the press on Start the
//           first picture goes ahead of it: a quarter of a first visit's wait went into houses that picture does not have.
//   shown   what must share neither the line nor the first picture's frame, and waits for nothing else (the recorded sounds).
//   spare   what can come a little later (the missions, a rock's shapes): after the world is seen, and after every `turn`.

/** A page that draws no frames (another tab is in front) still gets ready, a piece at a time. */
const UNDRAWN_MS = 250;
/** A frame longer than this, and longer than this many of the machine's own, was carrying something already, so the next piece leaves one free
 *  after it. Of a slow machine's frames every one is long: resting after each, its people took twice as long to come. */
const LONG_MS = 25, LONG = 1.5;
/** Wanted pieces that go in one frame while they have taken less than this together, ms, and how many at most: more of them is more than the card takes in.
 *  With one a frame thirty pictures of the ground, the walls and the leaves kept the first villager waiting for ten seconds on a slow machine. */
const SMALL_MS = 5, SMALL = 4;
/** The longest every `turn` waits for the first picture. */
const HELD_MS = 5000;
/** Between two pieces that can wait. One a frame, the missions' shapes slowed the first half minute of a walk by a third on a weak machine. */
const REST_MS = 120;

/** Null where no game was begun (a test, a tool): then nobody waits for anything. */
let seen: boolean | null = null, going = false, before = 0, usual = LONG_MS / LONG; // the last frame looked at, and how long one takes here
let held: ReturnType<typeof setTimeout> | undefined; // set while Start is pressed and the world not drawn
let overdue = false; // and it was not drawn for so long that nothing waits for it any more: they take their turns as if it were
let served = 0, rest: ReturnType<typeof setTimeout> | undefined;
let peopleLast = false, laid = 0; // when the last piece that is no body's had its turn
const firsts: (() => void)[] = [], bodies: (() => void)[] = [], things: (() => void)[] = [], idle: (() => void)[] = [], later: (() => void)[] = [], filmed: (() => void)[] = [];

const waits = () => firsts.length + bodies.length + things.length;
const thing = () => { const go = things.shift(); if (go) laid = performance.now(); return go; };
const take = () => firsts.shift() ?? (peopleLast ? thing() ?? bodies.shift() : bodies.shift() ?? thing());

function next() {
  if (going || !(seen || overdue) || !(waits() || (seen && idle.length && rest === undefined))) return;
  going = true;
  let rested = false, frame = 0, undrawn: ReturnType<typeof setTimeout> | undefined;
  const serve = () => {
    cancelAnimationFrame(frame);
    clearTimeout(undrawn);
    const until = performance.now() + SMALL_MS;
    let left = SMALL;
    const give = () => {
      if (!waits() || left-- === 0 || performance.now() >= until) { going = false; next(); return; }
      served = performance.now();
      take()!();
      setTimeout(give, 0); // past all it does at once
    };
    if (waits()) { give(); return; }
    going = false;
    if (seen && rest === undefined) { rest = setTimeout(() => { rest = undefined; next(); }, REST_MS); idle.shift()?.(); }
    next();
  };
  // Nobody misses a frame: one piece after another, each past all it does at once.
  if (peopleLast) { setTimeout(serve, 0); return; }
  undrawn = setTimeout(serve, UNDRAWN_MS);
  const look = (at: number) => {
    const took = at - before, long = took > usual * LONG;
    before = at;
    usual = Math.max(LONG_MS / LONG, Math.min(took, usual * 1.1)); // it takes to a slower frame a little at a time
    if (!long || rested) { clearTimeout(undrawn); setTimeout(serve, 0); return; } // past this frame's drawing
    rested = true;
    frame = requestAnimationFrame(look);
  };
  frame = requestAnimationFrame(look);
}

const all = (list: (() => void)[]) => { for (const go of list.splice(0)) go(); };
const letGo = () => { clearTimeout(held); held = undefined; for (const list of [firsts, bodies, things]) all(list); };
/** Whether the world has been drawn: from then on pieces wait for each other. `pressed`: whether a player waits for it. */
export function worldSeen(yes: boolean | null, pressed = false) {
  seen = yes;
  if (yes) { clearTimeout(held); held = undefined; overdue = false; if (bars === 'coming') barsSoon(); }
  // All that waited let go at once was five parts of the world mounted in one go, 300 ms on a slow machine, just as the world was about to show.
  else if (yes === false && pressed) { if (!overdue) held ??= setTimeout(() => { held = undefined; overdue = true; next(); }, HELD_MS); }
  else { overdue = false; letGo(); }
  if (yes === null) all(later);
  // The frame that shows the world comes first.
  else if (yes) { const go = () => { cancelAnimationFrame(frame); clearTimeout(undrawn); if (seen) all(later); }, undrawn = setTimeout(go, UNDRAWN_MS), frame = requestAnimationFrame(() => setTimeout(go, 0)); }
  if (yes === null) { clearTimeout(rest); rest = undefined; all(idle); all(filmed); }
  next();
}
/** Whether a player still looks at the title or waits behind it: what the first picture can do without need not be made yet. */
export const unseen = () => seen === false;
/** What goes before the rest. `body`: anybody's. The ground is there in its plain colours, and a village without people is not. `first`: the player's own
 *  body, and what the opening film waits for (night/opening.ts): until it begins a new player sees one line on black, and none of the others. `picture`:
 *  what the first picture itself waits for (render/firstVillage.ts), so it waits for none, and only lets the page breathe between two pieces; after it, it goes first. */
export type Rank = 'first' | 'body' | 'picture';
export const turn = (rank?: Rank) => (rank === 'picture' && seen === false ? new Promise<void>((go) => { setTimeout(go, 0); }) : seen || overdue || held !== undefined ? new Promise<void>((go) => {
  (rank === 'first' || rank === 'picture' ? firsts : rank === 'body' ? bodies : things).push(go);
  next();
}) : Promise.resolve());
export const shown = () => (seen === false ? new Promise<void>((go) => { later.push(go); }) : Promise.resolve());
export const spare = () => (seen === null ? Promise.resolve() : new Promise<void>((go) => { idle.push(go); next(); }));

let builds = () => false;
/** Whoever has the card build programs says here whether it still does. */
export const buildsWhile = (yes: () => boolean) => { builds = yes; };
/** Whether the last frame met something the card has no program for yet. */
export const building = () => builds();
let anew = false;
/** A card that took a lost one's place has still to be given all its programs (render/nodePostFx.tsx), some seventy of them, and nobody sees the picture until it has them
 *  (game/contextRecovery.ts). Built in the first frame, one after the other while the browser waited, they kept a slow machine from drawing anything for half a minute. */
export const allNew = (yes: boolean) => { anew = yes; };
export const isAllNew = () => anew;
const LOOK_MS = 250, REST_LOOKS = 4;
/** Once for a second nothing waited for its turn or for the card: for what is only there to be looked at (the title's moving meadow, which the title asks for
 *  when the world behind it stands, and a friend's door at once: no world is behind that). Never, once `off`. */
export const atRest = (off: AbortSignal) => new Promise<void>((go) => {
  let quiet = 0;
  const look = setInterval(() => {
    if (off.aborted) { clearInterval(look); return; }
    quiet = !waits() && !building() ? quiet + 1 : 0;
    if (quiet >= REST_LOOKS) { clearInterval(look); go(); }
  }, LOOK_MS);
});
/** Milliseconds since the last wanted piece had its turn; nought while any waits. */
export const quietFor = () => (waits() ? 0 : performance.now() - served);
/** While the curtain is down (night/opening.ts) nobody misses the people, and the houses, the trees and the ground's pictures go before them. */
export const letPeopleWait = (yes: boolean) => { peopleLast = yes; if (!yes) all(filmed); };
/** Once the curtain is up, or before, when all else is done. For what only makes good better: the thick grass's programs, a dozen at once, kept every core of a small Mac for
 *  five seconds of a very first visit, and the hero whom the film waits for stood in line behind them. */
export const curtainUp = () => (peopleLast ? new Promise<void>((go) => {
  const early = new AbortController();
  filmed.push(() => { early.abort(); go(); });
  void atRest(early.signal).then(go);
}) : Promise.resolve());
/** From the press on Start until the bars over the world were painted once. For that the browser has the card build some twenty small programs of its own, one after the other on
 *  the thread that shows every picture, and each of them stood in line behind what the game had asked for: behind the thick grass's two the page stood still for three to four
 *  seconds under the opening film, and so did the film. So the game asks for none until they are there: a quarter of a second with quick frames in a row, or BARS_LONGEST_MS. */
const BARS_MS = 250, BARS_FRAMES = 4, QUICK_MS = 70, BARS_LONGEST_MS = 3000;
let bars: 'none' | 'coming' | 'painted' = 'none', barsLate: ReturnType<typeof setTimeout> | undefined;
const afterBars: (() => void)[] = [];
const barsPainted = () => { clearTimeout(barsLate); bars = 'painted'; all(afterBars); };
/** When they were painted, for who shows them behind the title until then. */
export const barsDone = () => bars === 'painted' ? Promise.resolve() : new Promise<void>((go) => { afterBars.push(go); });
/** Start is pressed: the first time of a visit they are waited for. */
export function barsCome() { if (bars === 'none') { bars = 'coming'; if (seen) barsSoon(); } }
const barsSoon = () => { barsLate ??= setTimeout(barsPainted, BARS_LONGEST_MS); };
/** They are in the page. */
export function barsUp() {
  if (bars !== 'coming') return;
  const from = performance.now();
  let was = from, quick = 0;
  const look = () => {
    const now = performance.now();
    quick = now - was < QUICK_MS ? quick + 1 : 0;
    was = now;
    if (bars === 'coming') { if (quick >= BARS_FRAMES && now - from > BARS_MS) barsPainted(); else requestAnimationFrame(look); }
  };
  requestAnimationFrame(look);
}
/** Whether the card is the bars' own, and how to wait until it is not. */
export const barsFirst = () => !!seen && bars === 'coming';
export const afterTheBars = () => (barsFirst() ? new Promise<void>((go) => { afterBars.push(go); }) : Promise.resolve());

/** Whether nobody sees the world yet: the title is up, or the curtain down. Then a long frame costs nobody anything, and a short one only time. */
export const outOfSight = () => seen === false || (!!seen && peopleLast);
const LAID_MS = 400;
/** Whether all that stands in the land had its turn, and nothing more has come for a moment. */
export const landLaid = () => seen === null || (!!seen && !firsts.length && !things.length && performance.now() - laid > LAID_MS);
