// turns.ts: the game goes on getting ready for some twenty seconds after it is first seen, and a frame that meets three
// pieces of that at once stands still. So each piece waits for its turn here: one to a frame, after that frame is drawn.
//   turn    what is wanted as soon as it can be: a body, the hands. Before the world is seen nobody waits: it answers at once.
//   shown   what must not share the line with the first picture, and nothing else (the recorded sounds).
//   spare   what can come a little later (the missions, a rock's shapes): after the world is seen, and after every `turn`.

/** A page that draws no frames (another tab is in front) still gets ready, a piece at a time. */
const UNDRAWN_MS = 250;
/** A frame longer than this was carrying something already, so the next piece leaves one free after it. */
const LONG_MS = 25;
/** Between two pieces that can wait. One a frame, the missions' shapes slowed the first half minute of a walk by a third on a weak machine. */
const REST_MS = 120;

/** Null where no game was begun (a test, a tool): then nobody waits for anything. */
let seen: boolean | null = null, going = false, before = 0; // the last frame looked at
let served = 0, rest: ReturnType<typeof setTimeout> | undefined;
const wanted: (() => void)[] = [], idle: (() => void)[] = [], later: (() => void)[] = [];

function next() {
  if (going || !seen || !(wanted.length || (idle.length && rest === undefined))) return;
  going = true;
  let rested = false, frame = 0;
  const serve = () => {
    cancelAnimationFrame(frame);
    clearTimeout(undrawn);
    going = false;
    const go = wanted.shift();
    if (go) { served = performance.now(); go(); }
    else if (rest === undefined) { rest = setTimeout(() => { rest = undefined; next(); }, REST_MS); idle.shift()?.(); }
    next();
  };
  const undrawn = setTimeout(serve, UNDRAWN_MS);
  const look = (at: number) => {
    const long = at - before > LONG_MS;
    before = at;
    if (!long || rested) { clearTimeout(undrawn); setTimeout(serve, 0); return; } // past this frame's drawing
    rested = true;
    frame = requestAnimationFrame(look);
  };
  frame = requestAnimationFrame(look);
}

/** Whether the world has been drawn: from then on pieces wait for each other. */
export function worldSeen(yes: boolean | null) {
  seen = yes;
  if (!yes) for (const go of wanted.splice(0)) go();
  if (yes !== false) for (const go of later.splice(0)) go();
  if (yes === null) { clearTimeout(rest); rest = undefined; for (const go of idle.splice(0)) go(); }
  next();
}
export const turn = () => (seen ? new Promise<void>((go) => { wanted.push(go); next(); }) : Promise.resolve());
export const shown = () => (seen === false ? new Promise<void>((go) => { later.push(go); }) : Promise.resolve());
export const spare = () => (seen === null ? Promise.resolve() : new Promise<void>((go) => { idle.push(go); next(); }));

let builds = () => false;
/** Whoever has the card build programs says here whether it still does. */
export const buildsWhile = (yes: () => boolean) => { builds = yes; };
/** Whether the last frame met something the card has no program for yet. Never, where three builds a thing on the spot (WebGL). */
export const building = () => builds();
const LOOK_MS = 250, REST_LOOKS = 4;
/** Once for a second nothing waited for its turn or for the card: for what is only there to be looked at (the title's moving meadow, which the title asks for
 *  when the world behind it stands, and a friend's door at once: no world is behind that). Never, once `off`. */
export const atRest = (off: AbortSignal) => new Promise<void>((go) => {
  let quiet = 0;
  const look = setInterval(() => {
    if (off.aborted) { clearInterval(look); return; }
    quiet = !wanted.length && !building() ? quiet + 1 : 0;
    if (quiet >= REST_LOOKS) { clearInterval(look); go(); }
  }, LOOK_MS);
});
/** Milliseconds since the last wanted piece had its turn; nought while any waits. */
export const quietFor = () => (wanted.length ? 0 : performance.now() - served);
