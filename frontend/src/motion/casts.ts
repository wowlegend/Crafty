// casts.ts: a hero's body at its spells, by the names of its recorded moves (scripts/art/motion/moves/cast.py): a quick throw for each element, the
// stance its great spell gathers in, that one let go, and a Heart that wakes.
import type { Play } from './body.ts';
import type { Motion } from './pack.ts';

type By<T extends string> = Readonly<{ [E in 'fire' | 'frost' | 'storm' | 'void']: `${E}${T}` }>;
/** A loop, for as long as the spell is held. */
export const GATHERS: By<'Gather'> = { fire: 'fireGather', frost: 'frostGather', storm: 'stormGather', void: 'voidGather' };
export const GREATS: By<'Great'> = { fire: 'fireGreat', frost: 'frostGreat', storm: 'stormGreat', void: 'voidGreat' };
export const AWAKENS = 'awaken';

/** A spell leaves at the press, and the hand is out this long after it, ms: as the quick ones are cut. The great ones and the awakening are cut with
 *  all of their wind-up, and it has been: the stance they gathered in, the press itself. They are taken up as far in as brings the hand out no later. */
const OUT_MS = 130;
/** The awakening's stamp ends a long breath in: as much of it as there is time for goes by at this pace. */
const WAKES = 1.6, WAKE_MS = 190;
const LATE: ReadonlySet<string> = new Set([...Object.values(GREATS), AWAKENS]);
/** Both arms are at it, and not the one that casts. */
export const ARMFULS: ReadonlySet<string> = new Set([...Object.values(GATHERS), ...LATE]);

/** How the body plays `name`, `since` ms after the spell it is for; a move that is no spell's is played from its start. */
export function castPlay(motion: Motion, name: string, since: number): Play {
  const wakes = name === AWAKENS, rate = wakes ? WAKES : 1, live = LATE.has(name) ? motion.clips.get(name)?.live : null;
  return { at: (live ? Math.max(0, live[0] - (wakes ? WAKE_MS : OUT_MS) * rate) : 0) + Math.max(0, since) * rate, rate };
}
