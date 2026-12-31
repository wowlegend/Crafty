// landVisit.ts: the hero flies from home to a land under a law (world/law.ts), and home again: their own valley as it would be under a long winter, a near moon or
// a sea that hangs overhead. It is a visit as one to a friend is (net/guestSave.ts): the hero and all that is theirs go along and come home, and the world at home
// stays as they left it, to the block. What a friend's page keeps of its world, this one keeps itself, beside the world it belongs to (game/worldSaves.ts
// writeLand). A page that is loaded again there, or was closed, is home. The lantern that carries them is missions/lanterns/lawLantern.ts.
import { HALF_CYCLE_UNITS } from '../game/dayNight.ts';
import { story } from '../game/road.ts';
import { buildSaveData, type Stored } from '../game/saveSchema.ts';
import { forgetLoad, takeBootNote, writeBootNote } from '../game/worldBoot.ts';
import { listWorlds, readLand, readWorld, writeLand } from '../game/worldSaves.ts';
import { sessionStore } from '../game/worldSwitch.ts';
import { t } from '../i18n/i18n.ts';
import { LAW_STRINGS } from '../i18n/lawStrings.ts';
import { joinedSave, worldPart, type WorldPart } from '../net/guestSave.ts';
import { net } from '../net/role.ts';
import { saveHome } from '../net/saveHome.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { LANDS, lawOf, underLaw, type Land, type Law } from '../world/law.ts';
import { FIRST_WORLD_SEED } from '../world/worldSeed.ts';
import { mergeStrings } from './nightStrings.ts';

/** How much of the day has gone as one comes for the first time: a near moon wants the evening before it. */
export const HOUR: Partial<Record<Law, number>> = { winter: 0.14, moon: 0.84, mirror: 0.42, wind: 0.36 };
export const hourOf = (law: Law) => HALF_CYCLE_UNITS * (HOUR[law] ?? 0.3);

export const lawNamed = (name: unknown): Land | null => LANDS.find((law) => law === name) ?? null;

/** What a land needs to be played: anything else in it is checked as any save is, when it is loaded. */
const isLand = (part: unknown): part is WorldPart => { const p = part as Partial<WorldPart> | null; return !!p && typeof p === 'object' && Array.isArray(p.world_data?.blocks) && Array.isArray(p.chests) && typeof p.game_state === 'object' && p.game_state !== null; };

/** The land of `home`'s own hills under `law`, that nobody has been to: its fire burns, and its nights are as dark as the hero is used to. */
export function firstLand(home: Stored, law: Law): WorldPart {
  const { game_state: state, progression } = home as { game_state?: Record<string, unknown>; progression?: Record<string, unknown> }, fresh = useGameStore.getInitialState();
  const made = buildSaveData({
    ...fresh, worldSeed: underLaw(Number(state?.worldSeed ?? FIRST_WORLD_SEED), law), landKept: state?.landKept === true, isDay: true, gameTime: hourOf(law), hearthLit: true, hearthFlame: 1,
  }, { position: { x: 0, y: 18, z: 0 } });
  return { ...worldPart(made), game_state: { ...worldPart(made).game_state, dark: state?.dark }, nightCount: Number(progression?.nightCount) || 0 } as WorldPart;
}

/** The save this page plays: `home`'s hero in that land, who stands at `at`. Its shrines are its own, and not a friend's (net/guestSave.ts friendShrines). */
export function heroIn(home: Stored, land: WorldPart, at: { x: number; y: number; z: number }) {
  const save = joinedSave(home, land, at);
  return { ...save, game_state: { ...save.game_state, landKept: land.game_state.landKept === true, shrines: land.game_state.shrines } };
}

/** Where the hero comes down: by the lantern (missions/lanterns/lawLantern.ts), which is where it takes them home from too. */
const COMES_DOWN = { x: -5.6, y: 30, z: 18.2 };

/** Whether this browser has room for that land beside the hero's world: it is put there before anybody flies, so that nobody comes to one that cannot be kept. */
export function roomFor(id: string, law: Land): boolean {
  if (readLand(id, law)) return true;
  const data = readWorld(id);
  return !!data && writeLand(id, law, firstLand(data, law));
}

/** Load the land that this tab's note names, with the hero of the world it names. False where it could not be: then the page goes home, by a note of its own. */
export function visitLand(): boolean {
  const session = sessionStore(), note = session && takeBootNote(session), law = lawNamed(note?.law), id = note?.world;
  if (!session || !law || !id) return false;
  const data = readWorld(id), entry = listWorlds().find((w) => w.id === id), store = useGameStore, back = () => { writeBootNote(session, { world: id }); return false; };
  if (!data || !entry) return back();
  mergeStrings(LAW_STRINGS);
  const kept = readLand(id, law), land = isLand(kept) && lawOf(Number(kept.game_state.worldSeed)) === law ? kept : firstLand(data, law);
  try {
    store.getState().loadWorldData(heroIn(data, land, COMES_DOWN) as Stored);
  } catch (err) {
    console.error(`landVisit: the land under ${law} did not load`, err);
    forgetLoad(store);
    return back();
  }
  story.away = law; story.flown = true;
  net.save = saveHome({ id, name: entry.name ?? null, data }, null, (live) => writeLand(id, law, worldPart(live)));
  net.home = () => id;
  store.setState({ continueWorld: { id: null, name: t(`law.${law}`), level: store.getState().level, savedAt: null } });
  return true;
}
