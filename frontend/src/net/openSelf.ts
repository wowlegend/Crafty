// openSelf.ts: who this player is in the worlds open to strangers, and where their house stands. The server there knows a player only by a
// number that was drawn here, and tells it to nobody: whoever has it is that player. A browser has one of its own, and a kept hero
// (net/keptHero.ts) another, which goes with it to every device: so nobody's house changes hands by a sign-in on a borrowed one.
const OWN = 'crafty.openSelf', HEROS = 'crafty.openHero';
const NAME = /^open-\d{1,4}$/, IS_WHO = /^[0-9a-f]{32}$/;
/** What says that a kept hero is open here (net/keptHero.ts). */
export const KEPT = 'crafty_kept_hero';
/** The world where they built the most, and how much: they are asked back there. */
export interface Home { name: string; n: number }
export interface OpenSelf { who: string; home: Home | null }
/** Blocks that make a house (src/open/rules.ts SOLID). */
const A_HOUSE = 12;

/** `v` as somebody there, or null when it is not. */
export function readSelf(v: unknown): OpenSelf | null {
  const { who, home } = (v ?? {}) as { who?: unknown; home?: Partial<Home> | null };
  if (typeof who !== 'string' || !IS_WHO.test(who)) return null;
  return { who, home: home && NAME.test(String(home.name)) && Number.isInteger(home.n) && home.n! > 0 ? { name: String(home.name), n: home.n! } : null };
}
const read = (key: string) => { try { return readSelf(JSON.parse(localStorage.getItem(key) ?? 'null')); } catch { return null; } };
const write = (key: string, self: OpenSelf | null) => { try { if (self) localStorage.setItem(key, JSON.stringify(self)); else localStorage.removeItem(key); } catch { /* this visit only */ } };
const slot = () => { try { return localStorage.getItem(KEPT) === null ? OWN : HEROS; } catch { return OWN; } };

const drawn = (): OpenSelf => ({ who: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''), home: null });

/** Who plays here now, there; null before they were ever in one. */
export const openSelf = () => read(slot());
export const openHome = () => openSelf()?.home ?? null;
/** Their number there, drawn when they have none. */
export function openWho(): string {
  const self = openSelf() ?? drawn();
  write(slot(), self);
  return self.who;
}
/** `n` blocks of theirs stand on their own ground in world `name`, as its server says when they come. */
export function builtIn(name: string, n: number) {
  const self = openSelf(), home = self?.home;
  if (!self || !NAME.test(name)) return;
  if (n >= A_HOUSE && (!home || home.name === name || n > home.n)) write(slot(), { ...self, home: { name, n } });
  else if (home?.name === name && n < A_HOUSE) write(slot(), { ...self, home: null }); // it is gone
}
/** `n` blocks were put up there in this visit. The page can't tell whose ground it was, so this only makes a first home, until the server says more. */
export function buildsIn(name: string, n: number) { if (n >= A_HOUSE && !openHome()) builtIn(name, n); }

/* ---------- a kept hero comes and goes ---------- */

/** The hero that was just opened here is `self` there. When that is who this browser is too, the browser knows best what was built since. */
export function heroIs(self: OpenSelf | null) { const own = read(OWN); write(HEROS, own && own.who === self?.who ? own : self); }
/** The hero was made here: it is who this browser is, unless that is another hero already. So what they build here signed out is theirs signed in. */
export function heroIsOwn(others: readonly (OpenSelf | null | undefined)[]) { const own = read(OWN) ?? drawn(); if (openSelf() || others.some((o) => o?.who === own.who)) return; write(OWN, own); write(HEROS, own); }
/** The server has them as `theirs`, and had them as `told` when this browser last heard. */
export function meetSelf(theirs: OpenSelf | null, told: string) {
  const mine = openSelf();
  if (!theirs || (mine?.who === theirs.who && JSON.stringify(mine) !== told)) return; // what changed here goes there next
  // Two devices each drew a number for one hero: the one with the greater house stays.
  if (mine && mine.who !== theirs.who && (mine.home?.n ?? 0) > (theirs.home?.n ?? 0)) return;
  write(HEROS, theirs);
}
/** The hero is closed here. Who it was goes on as this browser's own where that is the same, or, when the hero is `gone`, where there was none. */
export function heroLeaves(gone = false) {
  const own = read(OWN), hero = read(HEROS);
  if (hero && (own ? own.who === hero.who : gone)) write(OWN, hero);
  write(HEROS, null);
}
