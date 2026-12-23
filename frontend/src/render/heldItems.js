// What the player can hold, by the name the bag gives it: the one table a new weapon joins. Each file comes from
// scripts/art/forge/arms at its size in the hand, gripped at its origin with the shaft along +Y, so the same model
// sits in the first-person fist and in a third-person hand. A file is fetched when something first holds or shows it.
import stoneUrl from './models/sword-stone.glb?url';
import ironUrl from './models/sword-iron.glb?url';
import diamondUrl from './models/sword-diamond.glb?url';
import wandUrl from './models/wand.glb?url';
import { weaponByName } from '../game/weapons.js';

// A crate weapon's model joins by its file: models/arm-<slug>.glb (game/weapons.js), no line here.
const ARMS = import.meta.glob('./models/arm-*.glb', { query: '?url', import: 'default', eager: true });
import militiaUrl from './models/arm-militia-sword.glb?url';
import brambleUrl from './models/arm-bramble-blade.glb?url';
import emberbrandUrl from './models/arm-emberbrand.glb?url';
import stormcallerUrl from './models/arm-stormcaller.glb?url';
import sunsplitterUrl from './models/arm-sunsplitter.glb?url';
import everfrostUrl from './models/arm-everfrost.glb?url';

/**
 * model: the GLB; trail: the colour a swing leaves behind; edge: the height of the blade's foot and of its point, in
 * metres above the grip, which is where that trail runs from and to.
 */
const blade = (model, trail, edge) => Object.freeze({ model, trail, edge: Object.freeze(edge) });
export const BLADES = Object.freeze({
  'Stone Sword': blade(stoneUrl, '#A8B0B8', [0.12, 0.78]),
  'Iron Sword': blade(ironUrl, '#80D0FF', [0.12, 0.78]),
  'Diamond Sword': blade(diamondUrl, '#00FFFF', [0.12, 0.8]),
  'Militia Sword': blade(militiaUrl, '#C9D6E2', [0.12, 0.78]),
  'Bramble Blade': blade(brambleUrl, '#8FE06A', [0.12, 0.78]),
  Emberbrand: blade(emberbrandUrl, '#FF7A2E', [0.12, 0.79]),
  Stormcaller: blade(stormcallerUrl, '#8FB4FF', [0.14, 0.85]),
  Sunsplitter: blade(sunsplitterUrl, '#FFD25A', [0.18, 1.0]),
  Everfrost: blade(everfrostUrl, '#A6ECFF', [0.14, 0.88]),
});

/** How much longer a giant is in the hand than its plain one. */
export const GIANT_SCALE = 1.4;
// Where each kind's edge runs, for the trail: a spear's and a hammer's is the head at the end of the shaft.
const EDGE = { sword: [0.12, 0.8], knives: [0.08, 0.42], spear: [0.55, 0.95], axe: [0.3, 0.6], great: [0.14, 1.05], hammer: [0.4, 0.72] };
// Until a weapon's own model is in, the nearest blade there is stands in for it.
const STAND_IN = { common: stoneUrl, uncommon: ironUrl, rare: ironUrl, legendary: diamondUrl, mythic: diamondUrl };

const ARMED = new Map();
function armOf(name) {
  const w = weaponByName(name);
  if (!w) return null;
  if (!ARMED.has(name)) {
    const scale = w.giant ? GIANT_SCALE : 1;
    const edge = EDGE[w.style].map((y) => y * scale);
    ARMED.set(name, Object.freeze({ ...blade(ARMS[`./models/arm-${w.slug}.glb`] || STAND_IN[w.rarity], w.trail, edge), scale }));
  }
  return ARMED.get(name);
}

/** The blade a weapon's name stands for (a plain 'sword' is the iron one), or null for a hand with a wand in it. */
export const heldBlade = (weapon) => BLADES[weapon] || armOf(weapon) || (weapon === 'sword' ? BLADES['Iron Sword'] : null);

/** The wand's file, and where its gem sits above the grip. */
export const WAND = Object.freeze({ model: wandUrl, gem: Object.freeze([0, 0.42, 0]), gemRadius: 0.034 });
