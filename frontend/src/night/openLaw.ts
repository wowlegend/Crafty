// openLaw.ts: a page opened with a law in its address (`?law=winter`): the valley that this browser's player knows, or everybody's first one, under that law, in the light
// of day. It is a world of its own beside the others, and the same address comes back to it.
import { LAWS, lawOf, underLaw, type Law } from '../world/law.ts';
import { CARVED, FIRST_WORLD_SEED } from '../world/worldSeed.ts';
import { t } from '../i18n/i18n.ts';
import { LAW_STRINGS } from '../i18n/lawStrings.ts';
import { mergeStrings } from './nightStrings.ts';
import { spineAt } from './questSpine.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { HALF_CYCLE_UNITS } from '../game/dayNight.ts';
import { nextName } from '../game/newWorld.ts';
import { BEATS } from '../game/road.ts';
import { buildSaveData } from '../game/saveSchema.ts';
import { STARTING_BAG } from '../game/startingBag.ts';
import { latestOwnedWorld, writeBootNote } from '../game/worldBoot.ts';
import { emptyPlaceholder, listWorlds, mintWorldId, readWorld, writeWorld } from '../game/worldSaves.ts';
import { sessionStore } from '../game/worldSwitch.ts';

/** How much of the day has gone as one comes: a near moon wants the evening before it. */
const HOUR: Partial<Record<Law, number>> = { winter: 0.14, moon: 0.84, mirror: 0.42, wind: 0.36 };

const landIn = (id: string) => readWorld(id)?.game_state as { worldSeed?: number; landKept?: boolean } | undefined;

/** Make that world, or find it, and have this page load it. False for no law that is known, or a browser that keeps nothing. */
export function openLaw(said: string): boolean {
  const law = LAWS.find((l) => l === said), tab = sessionStore();
  if (!law || law === 'none' || !tab) return false;
  const last = latestOwnedWorld({ listWorlds, readWorld, emptyPlaceholder } as Parameters<typeof latestOwnedWorld>[0]), mine = last && landIn(last.entry.id);
  const seed = underLaw(Number(mine?.worldSeed ?? FIRST_WORLD_SEED), law);
  // By its hills and its law: a land's other words come to it later (world/worldMint.ts savedSeed).
  const there = listWorlds().find((w) => { const its = Number(landIn(w.id)?.worldSeed); return lawOf(its) === law && its % CARVED === seed % CARVED; });
  if (there) return writeBootNote(tab, { world: there.id });
  mergeStrings(LAW_STRINGS);
  const fresh = useGameStore.getInitialState(), id = mintWorldId(), name = nextName(t(`law.${law}`), listWorlds().map((w) => w.name ?? ''));
  const save = buildSaveData({
    ...fresh, travelGear: law === 'wind' ? { ...fresh.travelGear, glider: true } : fresh.travelGear, // a wind that bears a kite, and a kite
    worldSeed: seed, landKept: mine?.landKept === true, inventory: { ...fresh.inventory, blocks: { ...STARTING_BAG } },
    isDay: true, gameTime: HALF_CYCLE_UNITS * (HOUR[law] ?? 0.3), hearthLit: true, hearthFlame: 1, questSpine: spineAt(BEATS.length),
  }, { position: { x: 0, y: 18, z: 0 } });
  return writeWorld(id, { name, created_at: new Date().toISOString(), is_owner: true }, save) && writeBootNote(tab, { world: id });
}
