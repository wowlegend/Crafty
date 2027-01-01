// openNight.ts: a page opened by a night that a friend sent (`?night=`, sentNight.ts): a world of that land, a little before that dusk, with what stood round the fire
// then and a hero as strong. It is a world of this browser's own from there on, beside the others.
import { STARTING_BAG } from '../game/startingBag.ts';
import { CYCLE_UNITS, GAME_UNITS_PER_SECOND, HALF_CYCLE_UNITS } from '../game/dayNight.ts';
import { BEATS } from '../game/road.ts';
import { nextName } from '../game/newWorld.ts';
import { buildSaveData } from '../game/saveSchema.ts';
import { madeAtLeast } from '../game/plus.ts';
import { getItemSlot } from '../game/equipment.ts';
import { writeBootNote } from '../game/worldBoot.ts';
import { listWorlds, mintWorldId, readWorld, writeWorld } from '../game/worldSaves.ts';
import { sessionStore } from '../game/worldSwitch.ts';
import { t } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { ItemName } from '../data/items.ts';
import { LORD_STRINGS, nameOf } from './lords/words.ts';
import { FRESH } from './lords/rules.ts';
import { mergeStrings } from './nightStrings.ts';
import { spineAt } from './questSpine.ts';
import { readNight, type SentNight } from './sentNight.ts';

/** So long before the dusk it begins, seconds: to look round, and to build. */
const BEFORE_S = 75;

/** That night as a save, for a player who has played none of what came before it. */
export function saveOfNight(n: SentNight, code: string) {
  const fresh = useGameStore.getInitialState(), { night } = n.lord;
  return buildSaveData({
    ...fresh, worldSeed: n.seed, landKept: n.landKept, worldBlocks: new Map(n.walls), level: n.level,
    equipment: { ...fresh.equipment, weapon: n.blade as ItemName }, weaponTemper: madeAtLeast({}, n.blade, n.plus), inventory: { ...fresh.inventory, blocks: { ...STARTING_BAG, wood: 48, stone: 48, lantern: 2, 'Health Potion': 3 } },
    isDay: true, nightCount: night - 1, lastRewardedNight: night - 1, gameTime: (night - 1) * CYCLE_UNITS + HALF_CYCLE_UNITS - BEFORE_S * GAME_UNITS_PER_SECOND,
    hearthLit: true, hearthFlame: 1, sentNight: code, lords: { ...FRESH, coming: n.lord }, dark: { step: n.step, open: n.step, held: [] }, questSpine: spineAt(BEATS.length),
  }, { position: { x: 0, y: 18, z: 0 } });
}

/** Make the world of `code` and have this page load it, or go on with the one made from it before while its night is not over. `bad` for a link that says no
 *  night, `full` for a browser that has no room or keeps nothing. It stands last among the worlds, and behind the player's own till it is played on (game/worldBoot.ts): looking at it changes nothing of the player's own. */
export function openNight(code: string): 'here' | 'bad' | 'full' {
  const n = readNight(code, (name) => getItemSlot(name) === 'weapon'), tab = sessionStore();
  if (!n) return 'bad';
  if (!tab) return 'full';
  mergeStrings(LORD_STRINGS);
  const save = saveOfNight(n, code), begun = listWorlds().map((w) => ({ id: w.id, at: readWorld(w.id)?.game_state })).find(({ at }) => at?.sentNight === code && Number(at.gameTime) < n.lord.night * CYCLE_UNITS);
  if (begun) {
    if (begun.at!.gameTime === save.game_state.gameTime) useGameStore.setState({ titleNotice: 'sent.title' });
    return writeBootNote(tab, { world: begun.id }) ? 'here' : 'full';
  }
  const id = mintWorldId(), name = nextName(t('sent.world', { n: n.lord.night, lord: nameOf(t, n.lord.name) }), listWorlds().map((w) => w.name ?? ''));
  if (!writeWorld(id, { name, created_at: new Date().toISOString(), is_owner: true }, save, { byAge: true, atAnyCost: false }) || !writeBootNote(tab, { world: id })) return 'full';
  useGameStore.setState({ titleNotice: 'sent.title' });
  return 'here';
}
