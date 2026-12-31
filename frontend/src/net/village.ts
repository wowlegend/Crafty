// village.ts: a village that friends keep together: a world as those open to strangers are (cloud/world.ts), that only its link opens. It
// stands on the server, so whoever has the link builds on while the others are away.
const NAME = /^own-[CDFHJKMNPQRTVWXY2346789]{12}$/, KEY = 'crafty.village';
/** What a page asks for that wants a new one (`?open=own`). */
export const NEW_VILLAGE = 'own';
export const isVillage = (name: unknown): name is string => typeof name === 'string' && NAME.test(name);
/** The village this browser was last in. */
export function lastVillage(): string | null { try { const name = localStorage.getItem(KEY); return isVillage(name) ? name : null; } catch { return null; } }
/** They are in it: a page that loads again comes back to it, and so does the next visit. */
export function inVillage(name: string) {
  history.replaceState(null, '', `${location.pathname}?open=${name}`);
  try { localStorage.setItem(KEY, name); } catch { /* the link still has it */ }
}
