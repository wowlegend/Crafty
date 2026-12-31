// forGood.ts: which relic stands for each power of the Rift. The Lantern Road's last island gives one of them for good (missions/lanterns/run.ts), and its
// stones say what the relic does and not what the power did (scene.tsx).
import { ALL_RELICS, relicTier, RELIC_MAX_TIER, wornRelics, type RelicName } from '../../game/relics.ts';
import type { GameState } from '../../store/gameState.ts';
import { BOON_IDS, type BoonId } from './boons.ts';

export const RELIC_OF = Object.fromEntries((Object.entries(ALL_RELICS) as [RelicName, { power?: string }][]).flatMap(([name, r]) => (BOON_IDS.includes(r.power as BoonId) ? [[r.power, name]] : []))) as Partial<Record<BoonId, RelicName>>;
export const ownsRelic = (s: Pick<GameState, 'equipment' | 'inventory'>, n: RelicName) => wornRelics(s).some(([w]) => w === n) || (s.inventory?.blocks?.[n] ?? 0) > 0;
/** How many tiers of it they have now, 0 for none. */
export const tiersOf = (s: Pick<GameState, 'equipment' | 'inventory' | 'relicTiers'>, n: RelicName) => (ownsRelic(s, n) ? Math.min(RELIC_MAX_TIER, relicTier(s.relicTiers, n)) : 0);
