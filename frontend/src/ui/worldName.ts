// worldName.ts: what a world is called on screen. One its player never named is saved under the moment it was made
// (game/saveSchema.ts save_name), which reads as a file; it goes by a name of its own instead, drawn from its id, so it is
// the same at every visit and in either language.
import { unnamed } from '../game/worldSaves.js';

type Words = readonly (readonly [en: string, zh: string])[];
// Every one of the 256 pairs has to read as a place in both languages.
const FIRST: Words = [
  ['Ember', '余烬'], ['Moonlit', '月光'], ['Quiet', '静谧'], ['Amber', '琥珀'], ['Silver', '银色'], ['Northern', '北方'],
  ['Misty', '迷雾'], ['Starfall', '星落'], ['Windy', '长风'], ['Mossy', '青苔'], ['Frosted', '霜白'], ['Dusk', '暮色'],
  ['Hidden', '隐秘'], ['Golden', '金色'], ['Thunder', '雷鸣'], ['Far', '远方'],
];
const SECOND: Words = [
  ['Vale', '山谷'], ['Reach', '边境'], ['Shore', '海岸'], ['Heights', '高地'], ['Fields', '原野'], ['Hollow', '洼地'],
  ['Glade', '林地'], ['Crossing', '渡口'], ['Hills', '山丘'], ['Haven', '港湾'], ['Woods', '森林'], ['Meadow', '草甸'],
  ['Cliffs', '崖岸'], ['Hearth', '家园'], ['Isle', '岛屿'], ['Frontier', '疆土'],
];

/** `world` as the player reads it: the name they gave it, or its own. */
export function worldName(world: { id?: string | null; name?: string | null }, locale: string): string {
  if (world.name && !unnamed(world)) return world.name;
  let h = 2166136261;
  for (const c of world.id ?? '') h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = (h ^ (h >>> 15)) >>> 0;
  const a = FIRST[h % 16], b = SECOND[(h >>> 4) % 16];
  return locale === 'zh-CN' ? a[1] + b[1] : `${a[0]} ${b[0]}`;
}

/** A name to give a world, another one than `not`: a finger or a controller need not spell. */
export function aName(locale: string, not = ''): string {
  let name = not;
  for (let i = 0; i < 9 && name === not; i++) name = worldName({ id: String(Math.random()) }, locale);
  return name;
}
