// The small picture of a thing the forge made (scripts/art/forge/sheet.mjs --icons), by the name the bag gives it. A new
// weapon's picture joins by its file: ui/arms/<slug>.webp, the weapon's name in small letters with hyphens.
const FILES = import.meta.glob<string>('../arms/*.webp', { query: '?url', import: 'default', eager: true });
const SLUG: Record<string, string> = {
  sword: 'sword-iron', 'Stone Sword': 'sword-stone', 'Iron Sword': 'sword-iron', 'Diamond Sword': 'sword-diamond', 'Weapon Crate': 'crate',
};

/** The picture's address, or null for a thing that has only a glyph. A giant wears its plain one's picture. */
export function itemPicture(name: string | null | undefined): string | null {
  if (!name) return null;
  const slug = SLUG[name] ?? name.replace(/^Giant /, '').toLowerCase().replaceAll("'", '').replaceAll(' ', '-');
  return FILES[`../arms/${slug}.webp`] ?? null;
}
