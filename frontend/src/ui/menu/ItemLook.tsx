import type { ReactNode } from 'react';
import { useGameStore, EQUIPMENT_STATS } from '../../store/useGameStore.jsx';
import type { Counts, GameState } from '../../store/gameState.ts';
import type { GiantName } from '../../game/weapons.ts';
import type { Rarity } from '../../theme/tokens.ts';
import { useT, type Say } from '../../i18n/i18n.ts';
import { Icon, Panel, RarityPips } from '../primitives/index.ts';
import type { IconName } from '../primitives/Icon.tsx';
import { ItemIcon } from '../panels/itemUi.tsx';
import { getItemRarity, type BagKey } from '../../data/items.ts';
import { getItemSlot } from '../../game/equipment.ts';
import { relicByName, relicTier } from '../../game/relics.ts';
import { isForgeMaterial } from '../../game/forge.ts';
import { LOOT_BUY_PRICE } from '../../game/merchant.ts';
import { WARD_RADIUS_M } from '../../game/lights.ts';
import { idForBlock } from '../../world/blockIds.ts';
import { gearStatRows, type Stat, type Stats } from '../../game/gearCompare.ts';
import { consumeEffect } from '../../game/consumables.ts';
import { relicEffectText, TIER_NUMERAL } from '../relicText.ts';
import { CRATE } from '../../game/crates.ts';
import { WeaponLines } from '../crates/weaponText.tsx';
import { itemName } from './names.ts';

/** What each piece of gear gives, by its name; nothing for what is not gear. */
const STATS: Readonly<Record<string, Stats | undefined>> = EQUIPMENT_STATS;
export const STAT_ICON: Readonly<Record<Stat, IconName>> = { strength: 'sword', agility: 'run', intellect: 'magic', armor: 'shield' };
const STAT_TONE: Readonly<Record<Stat, string>> = { strength: 'text-stat-atk', agility: 'text-stat-spd', intellect: 'text-spell-arcane', armor: 'text-stat-def' };

/** What an item that is not gear is for, in words, each decided by the registry the game itself reads. */
function useOf(t: Say, name: BagKey) {
  if (name === CRATE) return t('crate.bramMore');
  const fx = consumeEffect(name);
  if (fx) return [fx.heal && t('look.heals', { n: fx.heal }), fx.mana && t('look.mana', { n: fx.mana }), fx.xp && t('look.xp', { n: fx.xp })].filter(Boolean).join(' ');
  if (name === 'chest') return t('inspect.chest');
  if (name === 'lantern') return t('inspect.lantern', { m: WARD_RADIUS_M });
  // A voxel the place verb puts in the world (world/blockIds.js); Leather and the like have none.
  if (idForBlock(name) !== null) return isForgeMaterial(name) ? t('inspect.blockForge') : t('inspect.block');
  if (isForgeMaterial(name)) return t('look.forge');
  const price = (LOOT_BUY_PRICE as Readonly<Counts>)[name];
  return price ? t('look.sells', { n: price }) : t('inspect.noUse');
}

/** One thing looked at closely: what it is, how rare, what it does, and what wearing it would change. */
export function ItemLook({ name, equipment, children }: { name: BagKey; equipment?: GameState['equipment']; children?: ReactNode }) {
  const t = useT();
  const tiers = useGameStore((s) => s.relicTiers);
  const temper = useGameStore((s) => s.weaponTemper?.[name as GiantName] || 0);
  const rarity: Rarity = getItemRarity(name);
  const slot = getItemSlot(name);
  const stats = STATS[name];
  const relic = relicByName(name);
  const worn = slot ? equipment?.[slot] : null;
  const against = worn && worn !== name ? STATS[worn] : null;
  return (
    <Panel variant="base" className="look" data-testid={relic ? 'relic-inspect' : 'item-look'}>
      <div className={`look-art text-rarity-${rarity}`}><ItemIcon itemName={name} size={86} /></div>
      <div className="look-name">{itemName(t, name)}</div>
      <div className={`look-kind text-rarity-${rarity}`}><RarityPips rarity={rarity} />{t(`rarity.${rarity}`)}{slot && ` · ${t(`slot.${slot}`)}`}</div>
      {relic && <>
        <div className="look-text text-accent-raise" data-testid="relic-tier">{t('relic.tier', { tier: TIER_NUMERAL[relicTier(tiers, name)] })}</div>
        <div className="look-text" data-testid="relic-effect">{relicEffectText(t, name, relicTier(tiers, name))}</div>
      </>}
      {!relic && !stats && <div className="look-text" data-testid="item-use">{useOf(t, name)}</div>}
      {!relic && stats && <WeaponLines name={name} temper={temper} className="look-text look-weapon" />}
      {/* The union of both stat sets (game/gearCompare.js): a stat the swap would cost shows as much as one it gains. */}
      {!relic && stats && (
        <div className="stats">
          {gearStatRows(stats, against ?? (worn === name ? stats : null)).map(({ key, value, active, diff }) => (
            <div key={key} data-testid={`gear-stat-${key}`}>
              <Icon name={STAT_ICON[key] || 'sparkles'} size={18} className={STAT_TONE[key]} />
              <span>{t(`stat.${key}`)}</span>
              <span className="tabular-nums" data-diff={diff} data-active={active}>
                <b>{value}</b>
                {diff !== 0 && worn !== name && <b className={diff > 0 ? ' stat-up' : ' stat-down'}>{'  '}{diff > 0 ? `+${diff}` : diff} <Icon name={diff > 0 ? 'arrow-up' : 'arrow-down'} size={12} className="inline align-baseline" /></b>}
              </span>
            </div>
          ))}
        </div>
      )}
      {children}
    </Panel>
  );
}
