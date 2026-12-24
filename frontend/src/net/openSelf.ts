// openSelf.ts: who this player is in the worlds open to strangers, and where their house stands. The server there knows a player only by a
// number that this browser drew, and tells it to nobody. A kept hero takes it along (net/keptHero.ts), so that they are one player on every
// device of theirs; and gives a borrowed browser its own back when they sign out, so that nobody's house changes hands by a sign-in.
const WHO = 'crafty.openWho', HOME = 'crafty.openHome', LENT = 'crafty.openLent';
const NAME = /^open-\d{1,4}$/, IS_WHO = /^[0-9a-f]{32}$/;
/** The world where they built the most, and how much: they are asked back there. */
export interface Home { name: string; n: number }
export interface OpenSelf { who: string; home: Home | null }
/** Blocks that make a house (src/open/rules.ts SOLID). */
const A_HOUSE = 12;

const read = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } };
const write = (key: string, v: string | null) => { try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v); } catch { /* this visit only */ } };
const isHome = (v: unknown): v is Home => { const h = v as Home | null; return !!h && typeof h === 'object' && NAME.test(String(h.name)) && Number.isInteger(h.n) && h.n > 0; };

export const openHome = () => { const h = read(HOME); return isHome(h) ? h : null; };
/** This browser's number there, drawn when there is none. */
export function openWho(): string {
  try { const kept = localStorage.getItem(WHO); if (kept && IS_WHO.test(kept)) return kept; } catch { /* unreadable: a new one */ }
  const who = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  write(WHO, who);
  return who;
}
/** `n` blocks of theirs stand on their own ground in world `name`, as its server says when they come. */
export function builtIn(name: string, n: number) {
  const home = openHome();
  if (!NAME.test(name)) return;
  if (n >= A_HOUSE && (!home || home.name === name || n > home.n)) write(HOME, JSON.stringify({ name, n }));
  else if (home?.name === name && n < A_HOUSE) write(HOME, null); // it is gone
}
/** `n` blocks were put up there in this visit. The page can't tell whose ground it was, so this only makes a first home, until the server says more. */
export function buildsIn(name: string, n: number) { if (n >= A_HOUSE && !openHome()) builtIn(name, n); }

/** Who they are there, to go with their hero; null before they were ever in one. */
export function openSelf(): OpenSelf | null { try { const who = localStorage.getItem(WHO); return who && IS_WHO.test(who) ? { who, home: openHome() } : null; } catch { return null; } }
/** Put by who this browser is. False where there is no room for that note: then nobody else moves in. */
function lend(was: OpenSelf | null) { if (read(LENT) === null) write(LENT, JSON.stringify(was ?? { who: '', home: null })); return read(LENT) !== null; }
/** The hero that is open here now is `self` there. Whoever this browser was before gets that back by `giveBack`. `first`: the hero just came here,
 *  so one who was never there is nobody yet, and not whoever played on this browser before. Of two devices that each made one of the same hero,
 *  the one with the greater house stays. */
export function become(self: unknown, first: boolean) {
  const { who, home } = (self ?? {}) as Partial<OpenSelf>, was = openSelf();
  if (typeof who !== 'string' || !IS_WHO.test(who)) {
    if (first && was && lend(was)) { write(WHO, null); write(HOME, null); }
    return;
  }
  if (was?.who === who) { if (isHome(home) && home.n > (was.home?.n ?? 0)) write(HOME, JSON.stringify(home)); return; }
  if ((!first && (was?.home?.n ?? 0) > (isHome(home) ? home.n : 0)) || !lend(was)) return;
  write(WHO, who);
  write(HOME, isHome(home) ? JSON.stringify(home) : null);
}
export function giveBack() {
  const was = read(LENT) as OpenSelf | null;
  if (!was) return;
  write(WHO, IS_WHO.test(was.who) ? was.who : null);
  write(HOME, isHome(was.home) ? JSON.stringify(was.home) : null);
  write(LENT, null);
}
