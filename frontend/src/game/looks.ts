// looks.ts: how a player's hero looks beside what they wear: the colours of their cloth, skin and hair, and of their fire. It is theirs and not a world's, so it lives in
// the browser beside which hero they are (heroes.ts), and friends are told of it (net/play.ts look). Every colour here is free.
import { create } from 'zustand';
import { HATS } from './armour.ts';
import type { HeroId } from './heroes.ts';

/** What of a hero takes a colour, in the order a look says them: add at the end. The body's own are marked on the model
 * (scripts/art/sculpt/bake.py PART); the fire is what burns in their lantern and at the Hearth of their world (render/fireColour.ts), and the
 * hat, the style and the step no colour but one of armour.ts HATS, STYLES and STEPS. The cape (render/cape.ts) and the lamp (render/lantern.ts) are the founder's, and come with the
 * pack (data/shop.ts). */
export const PARTS = ['cloth', 'hair', 'skin', 'second', 'legs', 'leather', 'fire', 'hat', 'style', 'step', 'cape', 'lamp'] as const;
export type Part = (typeof PARTS)[number];
/** What no colour is picked for: a thing that is worn, or not. */
const THINGS = ['hat', 'style', 'step', 'cape', 'lamp'] as const;
export type BodyPart = Exclude<Part, 'fire' | (typeof THINGS)[number]>;
export const isColoured = (p: Part): p is BodyPart | 'fire' => !(THINGS as readonly Part[]).includes(p);

/** The heads of hair to choose from beside the hero's own (scripts/art/sculpt/cast/style.py makes each on every hero's head). */
export const STYLES = ['shaven', 'crop', 'crest', 'long', 'twists', 'buns'] as const;
export type Style = (typeof STYLES)[number];

/** What comes up where a hero has trodden (scatter/steps.ts), and stands for a moment. The flowers are anybody's; each of the others is left to whoever
 *  beats a lord of the night with the body `of` (night/lords/rules.ts), and the stars to whoever binds a starlit creature (game/starlit.ts). A look names one by its place, counted from 1, so add at the end. */
export const STEPS = [
  { id: 'flowers' }, { id: 'frost', of: 'glacimane' }, { id: 'embers', of: 'emberhusk' }, { id: 'flames', of: 'pyrehorn' }, { id: 'crystals', of: 'geodolith' },
  { id: 'mushrooms', of: 'moss_brute' }, { id: 'webs', of: 'spider' }, { id: 'wisps', of: 'skeleton' }, { id: 'dusk', of: 'duskhound' }, { id: 'lava', of: 'calderox' },
  { id: 'stars', of: 'starlit' },
] as const satisfies readonly { id: string; of?: string }[];
export type Step = (typeof STEPS)[number]['id'];
/** What comes up in the steps of this hero: in Tansy's, flowers, unless she would rather have something else. */
export const stepOf = (look: Look, hero: HeroId | undefined): number => look.step || (hero === 'tansy' ? 1 : 0);

/** The colours of each. A look names one by its place, counted from 1, so add at the end. */
export const SWATCHES: Readonly<Record<Part, readonly string[]>> = {
  cloth: ['#c8413f', '#e2702a', '#dfae35', '#7f9c3c', '#2f6b45', '#2c8fa8', '#66b3e4', '#2f55b0', '#3b3a86', '#7d5bc0', '#8a3e78', '#d9698b', '#ece6da', '#8c8f94', '#33343c', '#7a4e32'],
  hair: ['#1e1716', '#3a2620', '#5a4030', '#7c5d43', '#a8825e', '#d2b074', '#ecdcb0', '#8e4524', '#c25a28', '#a9a7a3', '#eeece6', '#3f6fb0', '#7d5bc0', '#d8698b', '#3e8f5c', '#b8302e'],
  skin: ['#f0cfb8', '#e6b896', '#d9a57c', '#c99570', '#b17a56', '#9a6640', '#8a5636', '#6f452c', '#5c3826', '#4a2d22'],
  second: ['#55648a', '#6b3f3a', '#4d6b4a', '#7a6440', '#e2d4b8', '#8c8f94', '#3a3c48', '#6a4c7c', '#a8703c', '#3f7480'],
  legs: ['#73644f', '#5d5145', '#56546a', '#3a3c48', '#6b3f3a', '#4d6b4a', '#a59a86', '#7c4f30'],
  leather: ['#6a4934', '#8a5a34', '#3a2a22', '#2e3038', '#9a7a54', '#6e2f2a'],
  fire: ['#4d9dff', '#4fd884', '#a866ff', '#ff6b9e', '#e4eeff'],
  hat: HATS.map((h) => h.id),
  style: STYLES,
  step: STEPS.map((s) => s.id),
  cape: ['founder'],
  lamp: ['founder'],
};

/** A fire as it always burned. */
export const WARM_FIRE = '#ff9a3c';

/** What each part is painted in the model itself (the cast's own file, scripts/art/sculpt/cast/hero_*.py): a colour is laid over it by how it differs. Cloth is woven white. */
export const PAINTED: Readonly<Record<HeroId, Readonly<Record<Exclude<BodyPart, 'cloth'>, string>>>> = {
  warden: { hair: '#5a4030', skin: '#c99570', second: '#55648a', legs: '#73644f', leather: '#6a4934' },
  wayfinder: { hair: '#6a3119', skin: '#e3ae88', second: '#e2d4b8', legs: '#5d5145', leather: '#6b432b' },
  spellblade: { hair: '#3a2620', skin: '#8a5636', second: '#d8cbb0', legs: '#56546a', leather: '#5c3b2a' },
  tansy: { hair: '#8a3e1e', skin: '#e3b491', second: '#d9d0b4', legs: '#6b5a44', leather: '#6a4a34' },
};

/** For each part the colour chosen, by its place in SWATCHES counted from 1; 0 as they came. */
export type Look = Readonly<Record<Part, number>>;
export const AS_THEY_CAME: Look = { cloth: 0, hair: 0, skin: 0, second: 0, legs: 0, leather: 0, fire: 0, hat: 0, style: 0, step: 0, cape: 0, lamp: 0 };

/** A look as friends and the browser's store are told it: "3.0.0.0.0.0.0.0.0.0.0.0". */
export const lookCode = (look: Look): string => PARTS.map((p) => look[p]).join('.');
/** What a friend's page or an older visit says of one: whatever is no colour is as they came. */
export function lookTold(of: unknown): Look {
  const said = typeof of === 'string' && of.length < 40 ? of.split('.') : [];
  return Object.fromEntries(PARTS.map((p, i) => { const n = Number(said[i] ?? 0); return [p, Number.isInteger(n) && n > 0 && n <= SWATCHES[p].length ? n : 0]; })) as Record<Part, number>;
}
export const swatchOf = (look: Look, part: Part): string | null => SWATCHES[part][look[part] - 1] ?? null;

const KEY = 'crafty.look';
function kept(): Look {
  try { return lookTold(localStorage.getItem(KEY)); } catch { return AS_THEY_CAME; }
}
let chosen = kept(), paid = false;
/** What was paid for is seen on whoever has it, and waits, chosen as it was, on who has not. */
const shown = (): Look => (paid ? chosen : { ...chosen, cape: 0, lamp: 0 });
export const useOwnLook = create<{ look: Look }>(() => ({ look: shown() }));
/** Whether the founder's pack is this player's: the kept hero says so (net/keptHero.ts). */
export function wearsPaid(yes: boolean) { if (yes !== paid) { paid = yes; useOwnLook.setState({ look: shown() }); } }
/** What a link that carried worlds brought (worldArrival.ts) may have come after this file was read. */
export const readLookAgain = () => { chosen = kept(); useOwnLook.setState({ look: shown() }); };
export function chooseLook(part: Part, n: number) {
  chosen = lookTold(lookCode({ ...chosen, [part]: n }));
  useOwnLook.setState({ look: shown() });
  try { localStorage.setItem(KEY, lookCode(chosen)); } catch { /* this visit only */ }
}

const WON = 'crafty.hats';
/** The hats that are this player's, by their places counted from 1: anybody's, and those a mission gave in this world or in one before it.
 *  `missions`: this world's, or none of them where the world is a friend's: what they had done before is theirs. */
export function hatsOwned(missions: Readonly<Record<string, { done?: boolean } | undefined>> = {}): ReadonlySet<number> {
  let won: string[] = [];
  try { won = (localStorage.getItem(WON) ?? '').split(','); } catch { /* of this world alone */ }
  const mine = HATS.filter((h) => !('from' in h) || won.includes(h.id) || missions[h.from]?.done === true), now = mine.filter((h) => 'from' in h).map((h) => h.id).join(',');
  if (now !== won.filter(Boolean).join(',')) try { localStorage.setItem(WON, now); } catch { /* asked again next time */ }
  return new Set(mine.map((h) => HATS.indexOf(h) + 1));
}
/** This player had part in the end of the mission `id`: its hat, if it gives one and it is new to them. */
export function earnHat(id: string) {
  const hat = HATS.findIndex((h) => 'from' in h && h.from === id) + 1;
  if (!hat || hatsOwned().has(hat)) return null;
  hatsOwned({ [id]: { done: true } });
  return HATS[hat - 1]!.id;
}

const STEPPED = 'crafty.steps';
/** The steps that are this player's, by their places counted from 1. */
export function stepsOwned(): ReadonlySet<number> {
  let won: string[] = [];
  try { won = (localStorage.getItem(STEPPED) ?? '').split(','); } catch { /* the flowers alone */ }
  return new Set(STEPS.flatMap((s, i) => (!('of' in s) || won.includes(s.id) ? [i + 1] : [])));
}
/** This player had part in the fall of a lord with the body `type`, or bound what is `starlit`: its step, if it is new to them. */
export function earnStep(type: string): Step | null {
  const n = STEPS.findIndex((s) => 'of' in s && s.of === type) + 1, mine = stepsOwned();
  if (!n || mine.has(n)) return null;
  try { localStorage.setItem(STEPPED, STEPS.filter((s, i) => 'of' in s && (i + 1 === n || mine.has(i + 1))).map((s) => s.id).join(',')); } catch { return null; }
  return STEPS[n - 1]!.id;
}
