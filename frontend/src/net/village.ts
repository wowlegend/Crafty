// village.ts: a village that friends keep together: a world as those open to strangers are (cloud/world.ts), that only its link opens. It
// stands on the server, so whoever has the link builds on while the others are away.
const NAME = /^own-[CDFHJKMNPQRTVWXY2346789]{12}$/, KEY = 'crafty.villages', MOST = 30;
/** What a page asks for that wants a new one (`?open=own`). */
export const NEW_VILLAGE = 'own';
export const isVillage = (name: unknown): name is string => typeof name === 'string' && NAME.test(name);
/** The villages this browser was in, the last one first. Its name is the only way into one, so none is forgotten for another. */
export function villages(): string[] { try { const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(all) ? all.filter(isVillage) : []; } catch { return []; } }
/** It is gone, or has a link that this browser was not told: the friends page leads there no more. */
export function forgetVillage(name: string) { try { localStorage.setItem(KEY, JSON.stringify(villages().filter((v) => v !== name))); } catch { /* then it says so again */ } }
/** They are in it, by the link `was` when it has another now: a page that loads again comes back to it, and so does the next visit. */
export function inVillage(name: string, was: string | null = null) {
  history.replaceState(null, '', `${location.pathname}?open=${name}`);
  try { localStorage.setItem(KEY, JSON.stringify([name, ...villages().filter((v) => v !== name && v !== was)].slice(0, MOST))); } catch { /* the link still has it */ }
}
/** The copies of a village as a server told them: the hour of each, and how many blocks stood. */
export const copiesOf = (told: unknown) => (Array.isArray(told) ? told.filter((c): c is [at: number, blocks: number] => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])) : []);
