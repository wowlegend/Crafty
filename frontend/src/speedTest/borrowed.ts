// borrowed.ts: the speed test plays a world that nobody keeps. For the page's life every write of the game's goes to a copy
// in memory, whatever writes it, so no world, setting or note of the player's can be touched; what is read is their own
// settings, and never a world.

const A_WORLD = /^crafty_(world|active_world)|^crafty\.boot/;

/** A storage that reads through to `real`, but for the worlds, and keeps what is written to itself. `seed` stands over what is there. */
export function borrow(real: Pick<Storage, 'getItem'> | null, seed: Readonly<Record<string, string>> = {}): Storage {
  const own = new Map<string, string | null>(Object.entries(seed));
  const read = (key: string) => { try { return A_WORLD.test(key) ? null : real?.getItem(key) ?? null; } catch { return null; } };
  const held = () => [...own].filter(([, v]) => v !== null).map(([k]) => k);
  return {
    getItem: (key) => (own.has(key) ? own.get(key)! : read(key)),
    setItem: (key, value) => { own.set(key, String(value)); },
    removeItem: (key) => { own.set(key, null); },
    clear: () => { own.clear(); },
    key: (i) => held()[i] ?? null,
    get length() { return held().length; },
  };
}

/** Who has met the first night and the controls before: the test is of a game in play. */
const PLAYED = { crafty_onboarded: '1', crafty_controls_seen: '1', crafty_controls_card_done: '1' };

/** Where a player's worlds are kept for all their devices (net/keptHero.ts). */
const KEEPER = '/api/hero';

/** Stands the copies in for the page's two storages, and gives back the player's own, for the test's own result. The keeper of the player's worlds hears
 *  nothing from this page, for which there is none: it would be told that every world missing here was deleted, and all their devices after it. */
export function borrowStorage(page: Window = window): Storage | null {
  const real = (kind: 'localStorage' | 'sessionStorage') => { try { return page[kind]; } catch { return null; } };
  const own = real('localStorage'), tab = real('sessionStorage');
  Object.defineProperty(page, 'localStorage', { configurable: true, value: borrow(own, PLAYED) });
  Object.defineProperty(page, 'sessionStorage', { configurable: true, value: borrow(tab) });
  const ask = page.fetch;
  page.fetch = (what, how) => (new URL(what instanceof Request ? what.url : what, page.location.href).pathname === KEEPER ? Promise.resolve(new Response(null, { status: 404 })) : ask.call(page, what, how));
  return own;
}
