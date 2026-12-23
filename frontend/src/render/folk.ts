// folk.ts: what a neighbour's body does of its own accord, by recorded moves (scripts/art/motion/moves/folk.py): it waves as you come up, goes about
// its trade while it stands at its post alone, and now and then does some small thing of its own.
import type { BodyMotion } from '../motion/body.ts';

/** One who has gone unvisited this long, in world ms, waves when you come up. */
export const WAVE_AGAIN_MS = 45_000;
/** Left alone this long, it goes back to work. */
const WORK_MS = 1500;
/** Between one small thing and the next, ms, at the least. */
const FIDGET_MS = 9000;

export interface FolkMind { met: boolean; waved: number; alone: number; fidget: number }
export const makeFolkMind = (): FolkMind => ({ met: false, waved: -Infinity, alone: 0, fidget: 0 });

/** One frame, before the body steps. `stops`: it is a neighbour, who stands and turns to you; a settler goes on as they were. */
export function stepFolk(me: FolkMind, body: BodyMotion, { met, stops, standing }: { met: boolean; stops: boolean; standing: boolean }, wnow: number): void {
  const doing = body.clip?.name ?? '', free = !doing || doing === 'work' || doing === 'fidget';
  met &&= stops || standing;
  if (met && !me.met && free && wnow - me.waved >= WAVE_AGAIN_MS && body.has('wave')) {
    me.waved = wnow;
    body.play('wave', { blend: 260 });
  } else if ((met || !standing) && (doing === 'work' || doing === 'fidget')) body.play(null, { blend: 380 });
  me.met = met;
  if (met || !standing) { me.alone = me.fidget = wnow; return; }
  if (body.clip) return;
  if (body.has('work')) {
    if (wnow - me.alone > WORK_MS) body.play('work', { blend: 520 });
  } else if (wnow - me.fidget > FIDGET_MS + (Math.abs(me.fidget) % 7000) && body.has('fidget')) {
    me.fidget = wnow;
    body.play('fidget', { blend: 400 });
  }
}
