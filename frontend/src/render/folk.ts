// folk.ts: what a neighbour's body does of its own accord, by recorded moves (scripts/art/motion/moves/folk.py): it waves as you come up,
// does what its day has it do where it stands (world/villageDay.ts), and now and then some small thing of its own.
import { inTune, roundMs, setRound } from '../game/dances.ts';
import { SONG } from '../game/settlers.ts';
import type { BodyMotion } from '../motion/body.ts';

/** One who has gone unvisited this long, in world ms, waves when you come up. */
export const WAVE_AGAIN_MS = 45_000;
/** Left alone this long, it goes back to what it was at. */
const BACK_MS = 1500;
/** Between one small thing and the next, ms, at the least. */
const FIDGET_MS = 9000;
/** Two who talk take turns this long, and the one who listens nods this far into the other's. */
const TURN_MS = 6400, NOD_MS = 3000;

interface FolkMind { did: number; met: boolean; greets: boolean; waved: number; alone: number; fidget: number; said: number }
export const makeFolkMind = (): FolkMind => ({ did: 0, met: false, greets: false, waved: -Infinity, alone: 0, fidget: 0, said: -1 });

const SEATED: ReadonlySet<string> = new Set(['sitDown', 'sit', 'rise']);
/** What it lets go of the moment you come, or it walks. */
const IDLE: ReadonlySet<string> = new Set(['work', 'fidget', 'talk', 'nod', 'tend']);
/** What it goes on with though you come, its eyes on you: down on a knee among the hens. */
const GOES_ON = 'feed';
/** And this: who sings on the road wants to be heard (game/settlers.ts). */
const SINGS = 'sing';

/**
 * One frame, before the body steps. `stops`: it is a neighbour, who stands and turns to you; a settler goes on as they were.
 * `plays`, since `playsFrom`: a move it has been given, done once, before all else (pets/childLife.ts). `tells`: it is speaking to you. `turning`: it is not round to you yet. `doing`: what its day has it do here. `clock`: the world's, ms, the same for the two who talk; `first` is the one who begins.
 */
export function stepFolk(me: FolkMind, body: BodyMotion, { met, stops, standing, doing, tells = false, turning = false, first = false, clock = 0, plays = null, playsFrom = 0 }: { met: boolean; stops: boolean; standing: boolean; doing?: string | undefined; tells?: boolean | undefined; turning?: boolean; first?: boolean; clock?: number; plays?: string | null | undefined; playsFrom?: number | undefined }, wnow: number): void {
  const now = body.clip?.name ?? '';
  if (plays && playsFrom !== me.did && standing && !SEATED.has(now)) {
    me.did = playsFrom;
    me.met = met;
    me.alone = me.fidget = wnow;
    body.play(plays, { blend: 150 });
    return;
  }
  // One on a bench keeps their seat, whoever comes: the head turns to you (characterInstance.ts lookAt).
  if (doing === 'sit' && body.has('sit') && (!turning || SEATED.has(now))) {
    if (!SEATED.has(now) || now === 'rise') body.play('sitDown', { blend: 320, stays: true });
    else if (now === 'sitDown' && body.done) body.play('sit', { blend: 240 });
    me.met = met;
    return;
  }
  if (SEATED.has(now)) {
    if (now !== 'rise') body.play('rise', { blend: 240 });
    me.alone = me.fidget = wnow;
    return;
  }
  if (now === SINGS) {
    if (!standing || doing !== SINGS) body.play(null, { blend: 480 });
    me.alone = me.fidget = wnow;
    return;
  }
  if (doing === SINGS && standing && body.has(SINGS)) {
    const { ms } = body.motion.clips.get(SINGS)!;
    if (!roundMs(SONG)) setRound(SONG, ms); // the same round of the same dance as a hero's
    body.play(SINGS, { blend: 420, at: inTune(SONG, performance.now()) % ms });
    me.met = met;
    return;
  }
  if (now === GOES_ON) {
    if (!standing || doing !== GOES_ON) body.play(null, { blend: 480 });
    me.alone = me.fidget = wnow;
    return;
  }
  // What it says to you it says with its hands too, for as long as it says it.
  if (tells && standing && !turning && now !== 'wave' && body.has('talk')) {
    if (now !== 'talk') body.play('talk', { blend: 380 });
    me.met = met;
    return;
  }
  met &&= stops || standing;
  me.greets = met && (me.greets || (!me.met && wnow - me.waved >= WAVE_AGAIN_MS && body.has('wave')));
  // It turns to you first: a body that waves has its feet still.
  if (me.greets && !turning && (!now || IDLE.has(now))) {
    me.waved = wnow;
    me.greets = false;
    body.play('wave', { blend: 260 });
  } else if ((met || !standing || turning) && IDLE.has(now)) body.play(null, { blend: 380 }); // and with a move in hand its feet could not step round
  me.met = met;
  if (met || !standing || turning) { me.alone = me.fidget = wnow; return; }
  if (body.clip || wnow - me.alone < BACK_MS) return;
  if (doing === 'talk') {
    const turn = Math.floor(clock / TURN_MS), mine = (turn % 2 === 0) === first;
    if (turn === me.said || (!mine && clock % TURN_MS < NOD_MS)) return;
    me.said = turn;
    body.play(mine ? 'talk' : 'nod', { blend: 420 });
  } else if (doing && doing !== 'fidget' && body.has(doing)) body.play(doing, { blend: 520 });
  else if (wnow - me.fidget > (doing === 'fidget' ? 2200 : FIDGET_MS + (Math.abs(me.fidget) % 7000)) && body.has('fidget')) {
    me.fidget = wnow;
    body.play('fidget', { blend: 400 });
  }
}
