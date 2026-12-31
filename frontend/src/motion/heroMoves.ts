// heroMoves.ts: the packs a hero's body moves by (scripts/art/motion/moves), fetched when a hero is first drawn: its everyday
// life, what it does in any fight, its spells, and the blows of the kind of weapon it holds.
import dances from './packs/hero-dances.bin?url';
import cast from './packs/hero-cast.bin?url';
import emotes from './packs/hero-emotes.bin?url';
import life from './packs/hero-life.bin?url';
import any from './packs/hero.bin?url';
import axe from './packs/hero-axe.bin?url';
import great from './packs/hero-great.bin?url';
import hammer from './packs/hero-hammer.bin?url';
import knives from './packs/hero-knives.bin?url';
import spear from './packs/hero-spear.bin?url';
import sword from './packs/hero-sword.bin?url';
import { weaponByName, type Style } from '../game/weapons.ts';
import { DANCES, setRound } from '../game/dances.ts';
import { addMotion, joinMotion, loadMotion, type Motion } from './pack.ts';

const BLOWS: Readonly<Record<Style, string>> = { axe, great, hammer, knives, spear, sword };
const joined = new Map<string, Promise<Motion>>();

/** The kind of weapon `name` is; anything else in the hand is swung as a sword. */
export const styleOf = (name: unknown): Style => (typeof name === 'string' && weaponByName(name)?.style) || 'sword';

/** Every move of a hero who holds a weapon of this kind. `social`: with what friends say with their bodies. */
export function heroMoves(style: Style, social = false): Promise<Motion> {
  const key = `${style}${social ? '+' : ''}`;
  let p = joined.get(key);
  if (!p) {
    p = Promise.all([...(social ? [emotes] : []), life, any, cast, BLOWS[style]].map(loadMotion)).then((all) => joinMotion(...all));
    joined.set(key, p);
    p.catch(() => joined.delete(key));
  }
  return p;
}

/** Packs that not every hero needs, each fetched as it is first asked for. */
const more = new WeakMap<Motion, Set<string>>();
function teach(motion: Motion, url: string, then?: (pack: Motion) => void) {
  const has = more.get(motion) ?? new Set();
  more.set(motion, has);
  if (has.has(url)) return;
  has.add(url);
  loadMotion(url).then((pack) => { addMotion(motion, pack); then?.(pack); }, () => { has.delete(url); });
}
/** What one says to friends with the whole body, for a hero who came without it. */
export const teachWords = (motion: Motion) => teach(motion, emotes);
/** The dances, for whoever moves by `motion`: fetched as the first of them is danced. */
export function teachDances(motion: Motion) {
  teach(motion, dances, (pack) => { for (const { id } of DANCES) setRound(id, pack.clips.get(`dance.${id}`)!.ms); });
}
