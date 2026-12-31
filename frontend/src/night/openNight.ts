// openNight.ts: a page opened by a night that a friend sent (`?night=`, sentNight.ts): a world of that land, a little before that dusk, with what stood round the fire
// then and a hero as strong. It is a world of this browser's own from there on, beside the others.
import { STARTING_BAG } from '../game/startingBag.ts';
import { CYCLE_UNITS, GAME_UNITS_PER_SECOND, HALF_CYCLE_UNITS } from '../game/dayNight.ts';
import { BEATS } from '../game/road.ts';
import { nextName } from '../game/newWorld.ts';
import { buildSaveData } from '../game/saveSchema.ts';
import { weaponByName } from '../game/weapons.ts';
import { writeBootNote } from '../game/worldBoot.ts';
import { listWorlds, mintWorldId, writeWorld } from '../game/worldSaves.ts';
import { sessionStore } from '../game/worldSwitch.ts';
import { t } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { ItemName } from '../data/items.ts';
import { useLastNight } from './lastNight.ts';
import { LORD_STRINGS, nameOf } from './lords/words.ts';
import { FRESH } from './lords/rules.ts';
import { mergeStrings } from './nightStrings.ts';
import { spineAt } from './questSpine.ts';
import { readNight, type SentNight } from './sentNight.ts';

/** So long before the dusk it begins, seconds: to look round, and to build. */
const BEFORE_S = 75;

/** That night as a save, for a player who has played none of what came before it. */
export function saveOfNight(n: SentNight) {
  const fresh = useGameStore.getInitialState(), { night } = n.lord;
  return buildSaveData({
    ...fresh, worldSeed: n.seed, landKept: n.landKept, worldBlocks: new Map(n.walls), level: n.level,
    equipment: { ...fresh.equipment, weapon: n.blade as ItemName }, inventory: { ...fresh.inventory, blocks: { ...STARTING_BAG, wood: 48, stone: 48, lantern: 2, 'Health Potion': 3 } },
    isDay: true, nightCount: night - 1, lastRewardedNight: night - 1, gameTime: (night - 1) * CYCLE_UNITS + HALF_CYCLE_UNITS - BEFORE_S * GAME_UNITS_PER_SECOND,
    hearthLit: true, hearthFlame: 1, lords: { ...FRESH, coming: n.lord }, dark: { step: n.step, open: n.step, held: [] }, questSpine: spineAt(BEATS.length),
  }, { position: { x: 0, y: 18, z: 0 } });
}

/** Make the world of `code` and have this page load it. False for a link that says no night, or a browser that keeps nothing. */
export function openNight(code: string): boolean {
  const n = readNight(code, (name) => !!weaponByName(name)), tab = sessionStore();
  if (!n || !tab) return false;
  mergeStrings(LORD_STRINGS);
  const id = mintWorldId(), name = nextName(t('sent.world', { n: n.lord.night, lord: nameOf(t, n.lord.name) }), listWorlds().map((w) => w.name ?? ''));
  if (!writeWorld(id, { name, created_at: new Date().toISOString(), is_owner: true }, saveOfNight(n)) || !writeBootNote(tab, { world: id })) return false;
  useLastNight.setState({ theirs: n });
  useGameStore.setState({ titleNotice: 'sent.title' });
  return true;
}
