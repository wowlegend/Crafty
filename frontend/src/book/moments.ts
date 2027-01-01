// moments.ts: what the storybook is made of, kept as it happens: which moment, on which night, and a picture of it off the card. Only while the shop is open (shop/ShopWatch.tsx starts it),
// only in the player's own story, and only in this browser: a picture goes nowhere. Each kind is kept once in a world, so a whole book is some thirty pictures.
//
// A picture is taken a little after its moment, when there is most to see of it, and never of a page that is up over the game; the card hands the frame over and a helper does the rest, so
// that nobody feels it being taken.
import { EVENTS, on } from '../game/eventBus.ts';
import { bloodTonight } from '../game/bloodMoon.ts';
import { story } from '../game/road.ts';
import { listWorlds } from '../game/worldSaves.ts';
import { leadsWorld } from '../net/role.ts';
import { inCompany, onCompany } from '../net/players.ts';
import { nextFrame } from '../render/snapshot.ts';
import { isInputLive } from '../input/inputLive.ts';
import { getInput } from '../input/inputState.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { keepFrame } from './brush.ts';
import { NIGHTS, type Moment } from './tale.ts';

const STORE = 'moments';
export interface Kept extends Moment { world: string; blob?: Blob | undefined; w?: number; h?: number }
const asked = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error ?? new Error('the book is shut')); });
let opened: Promise<IDBDatabase> | undefined;
const db = () => (opened ??= (() => { const r = indexedDB.open('crafty-book', 1); r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: ['world', 'key'] }); }; return asked(r); })().catch((err) => { opened = undefined; throw err; }));
const at = async <T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>) => asked(work((await db()).transaction(STORE, mode).objectStore(STORE)));
const of = (world: string) => IDBKeyRange.bound([world], [world, []]);

/** What was kept of a world, in the order it happened; nothing where the browser keeps nothing. */
export async function momentsOf(world: string | null): Promise<Kept[]> {
  if (!world) return [];
  try { return ((await at('readonly', (s) => s.getAll(of(world)))) as Kept[]).sort((a, b) => a.at - b.at); } catch { return []; }
}
/** The pictures of worlds that are no longer here go too. */
async function tidy() {
  const here = new Set(listWorlds().map((w) => w.id)), ids = new Set(((await at('readonly', (s) => s.getAllKeys())) as [string, string][]).map(([w]) => w));
  for (const w of ids) if (!here.has(w) && w !== useGameStore.getState()._sessionWorldId) await at('readwrite', (s) => s.delete(of(w)));
}

/** How long after its moment a picture is taken, ms: as a fire stands, as a hero has come off the ground. What falls is taken as it falls. */
const WAIT: Readonly<Record<string, number>> = { kindle: 2600, dawn: 3500, light: 1500, blood: 6000, fly: 2200, cat: 700, friend: 12_000, mission: 1800, lord: 120 };
/** Where a page is up, or the hero lies, it is tried again so often. */
const AGAIN_MS = 2500, TRIES = 5;
const later = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });
const mine = () => { const s = useGameStore.getState(); return s.gameStarted && s._sessionWorldId && story.told && leadsWorld() ? s : null; };

const known = new Set<string>();
/** `picture`: false for what is told with a creature's portrait, or has no picture of its own. */
async function keep(key: string, { night, day, picture = true, name }: { night?: number; day?: boolean; picture?: boolean; name?: string } = {}) {
  const s = mine();
  if (!s) return;
  const world = s._sessionWorldId!, id = `${world} ${key}`;
  if (known.has(id)) return;
  known.add(id);
  if (await at('readonly', (x) => x.get([world, key]))) return;
  const moment: Kept = { world, key, night: night ?? s.nightCount ?? 1, day: day ?? s.isDay !== false, at: Date.now(), ...(name && { name }) };
  await at('readwrite', (x) => x.put(moment));
  if (!picture) return;
  await later(WAIT[key.split('.')[0]!] ?? 1500);
  for (let i = 0; i < TRIES; i++) {
    const now = useGameStore.getState();
    if (now._sessionWorldId !== world) return;
    if (isInputLive(now, getInput().active)) {
      const frame = await nextFrame().catch(() => null), got = frame && await keepFrame(frame);
      if (got) { await at('readwrite', (x) => x.put({ ...moment, pic: true, ...got })); return; }
    }
    await later(AGAIN_MS);
  }
}
const quietly = (key: string, more?: Parameters<typeof keep>[1]) => { keep(key, more).catch((err) => { known.clear(); console.warn('a moment for the storybook', key, err); }); };

/** From here on what happens is kept. Answers how to stop. */
export function keepMoments(): () => void {
  tidy().catch(() => { /* no room, or no store: the book has fewer pictures */ });
  let done = useGameStore.getState().missions, company = inCompany();
  const offs = [
    on(EVENTS.kindle, () => quietly('kindle', { night: 0, day: false })),
    on(EVENTS.dawn, (night) => { const s = useGameStore.getState(); if (NIGHTS.includes(night) && s.hearthLit === true && s.hearthFlame > 0) quietly(`dawn.${night}`, { night, day: true }); }),
    on(EVENTS.nightfall, (night) => { if (bloodTonight(useGameStore.getState())) quietly('blood', { night, day: false }); }),
    on(EVENTS.lightHome, () => quietly('light')),
    on(EVENTS.tookPart, (who) => { const s = useGameStore.getState(); if (who === 'dragon') quietly('mission.dragon'); else quietly(`lord.${s.nightCount}`, { night: s.nightCount, day: false }); }),
    on(EVENTS.verbUsed, (verb) => { if (verb === 'glide') quietly('fly'); }),
    on(EVENTS.catStroked, () => quietly('cat')),
    on(EVENTS.friendNews, ({ kind, type, first, starlit }) => { if (kind === 'joined' && (first || starlit)) quietly(`joined.${type}${starlit ? '.star' : ''}`, { picture: false }); }),
    on(EVENTS.victory, () => quietly('won', { picture: false })),
    onCompany(() => { if (inCompany() !== company) { company = !company; if (company) quietly('friend'); } }),
    useGameStore.subscribe((s) => {
      if (s.missions === done) return;
      const was = done;
      done = s.missions;
      for (const [id, m] of Object.entries(s.missions)) if ((m as { done?: boolean } | undefined)?.done && !(was as Record<string, { done?: boolean } | undefined>)[id]?.done) quietly(`mission.${id}`);
    }),
  ];
  return () => { for (const off of offs) off(); };
}
