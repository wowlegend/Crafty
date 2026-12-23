// What the player can hold, by the name the bag gives it: the one table a new weapon joins. Each file comes from
// scripts/art/forge/arms at its size in the hand, gripped at its origin with the shaft along +Y, so the same model
// sits in the first-person fist and in a third-person hand. A file is fetched when something first holds or shows it.
import stoneUrl from './models/sword-stone.glb?url';
import ironUrl from './models/sword-iron.glb?url';
import diamondUrl from './models/sword-diamond.glb?url';
import wandUrl from './models/wand.glb?url';
import { weaponByName } from '../game/weapons.ts';

// A crate weapon's model joins by its file: models/arm-<slug>.glb (game/weapons.js), no line here.
const ARMS = import.meta.glob('./models/arm-*.glb', { query: '?url', import: 'default', eager: true });

/**
 * model: the GLB; trail: the colour a swing leaves behind; edge: the height of the blade's foot and of its point, in
 * metres above the grip, which is where that trail runs from and to.
 */
const blade = (model, trail, edge) => Object.freeze({ model, trail, edge: Object.freeze(edge) });
export const BLADES = Object.freeze({
  'Stone Sword': blade(stoneUrl, '#A8B0B8', [0.12, 0.78]),
  'Iron Sword': blade(ironUrl, '#80D0FF', [0.12, 0.78]),
  'Diamond Sword': blade(diamondUrl, '#00FFFF', [0.12, 0.8]),
});

/** How much longer a giant is in the hand than its plain one. */
export const GIANT_SCALE = 1.4;
// Where each kind's edge runs, for the trail: a spear's and a hammer's is the head at the end of the shaft.
const EDGE = { sword: [0.12, 0.8], knives: [0.08, 0.42], spear: [0.55, 0.95], axe: [0.3, 0.6], great: [0.14, 1.05], hammer: [0.4, 0.72] };
// A model whose edge runs otherwise than its kind's.
const OWN_EDGE = {
  stormcaller: [0.14, 0.85], everfrost: [0.14, 0.88], sunsplitter: [0.18, 1.0], gravecleaver: [0.14, 0.96],
  'twin-knives': [0.08, 0.36], 'galewing-knives': [0.08, 0.38], 'watchmans-pike': [0.55, 0.86],
  'wood-axe': [0.32, 0.51], reaver: [0.42, 0.67], 'masons-maul': [0.45, 0.65], worldbreaker: [0.46, 0.66],
};
// Until a weapon's own model is in, the nearest blade there is stands in for it.
const STAND_IN = { common: stoneUrl, uncommon: ironUrl, rare: ironUrl, legendary: diamondUrl, mythic: diamondUrl };

const ARMED = new Map();
function armOf(name) {
  const w = weaponByName(name);
  if (!w) return null;
  if (!ARMED.has(name)) {
    const scale = w.giant ? GIANT_SCALE : 1;
    const edge = (OWN_EDGE[w.slug] || EDGE[w.style]).map((y) => y * scale);
    ARMED.set(name, Object.freeze({ ...blade(ARMS[`./models/arm-${w.slug}.glb`] || STAND_IN[w.rarity], w.trail, edge), scale, pair: w.style === 'knives' })); // a pair is held one in each hand
  }
  return ARMED.get(name);
}

/** The blade a weapon's name stands for (a plain 'sword' is the iron one), or null for a hand with a wand in it. */
export const heldBlade = (weapon) => (Object.hasOwn(BLADES, weapon ?? '') ? BLADES[weapon] : null) || armOf(weapon) || (weapon === 'sword' ? BLADES['Iron Sword'] : null);

/** The wand's file, and where its gem sits above the grip. */
export const WAND = Object.freeze({ model: wandUrl, gem: Object.freeze([0, 0.42, 0]), gemRadius: 0.034 });
