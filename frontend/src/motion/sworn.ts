// sworn.ts: the moves of a man of stone (missions/secrets/KnightView.tsx): a hero's with a greatsword, by the names a monster's
// body goes by (render/recorded.ts), and a husk's kneel for his yielding. They share one skeleton.
import husk from './packs/mob-husk.bin?url';
import { heroMoves } from './heroMoves.ts';
import { joinMotion, loadMotion, type Clip, type Motion } from './pack.ts';

const AS: Readonly<Record<string, string>> = { wake: 'say.ready', flinchF: 'hurtF', flinchB: 'hurtB', flinchL: 'hurtL', flinchR: 'hurtR', staggerF: 'reelF', staggerB: 'reelB', staggerL: 'reelL', staggerR: 'reelR' };

export async function swornMoves(): Promise<Motion> {
  const [hero, brute] = await Promise.all([heroMoves('great', true), loadMotion(husk)]);
  const kneel = brute.clips.get('kneel')!, all = joinMotion(hero, { joints: brute.joints, clips: new Map<string, Clip>([['die', kneel], ['kneel', kneel]]) });
  const clips = new Map(all.clips);
  for (const [name, own] of Object.entries(AS)) clips.set(name, all.clips.get(own)!);
  return { joints: all.joints, clips };
}
