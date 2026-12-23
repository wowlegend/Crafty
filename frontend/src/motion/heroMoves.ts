// heroMoves.ts: the packs a hero's body moves by (scripts/art/motion/moves), fetched when a hero is first drawn: its everyday
// life, what it does in any fight, its spells, and the blows of the kind of weapon it holds.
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
import { joinMotion, loadMotion, type Motion } from './pack.ts';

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
