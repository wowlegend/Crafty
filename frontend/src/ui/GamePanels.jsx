import React from 'react';
import { GameMethods } from '../GameMethods';
import { useGameStore, EQUIPMENT_STATS } from '../store/useGameStore';
import { useShallow } from 'zustand/react/shallow';
import { BLOCK_TYPES } from '../world/Blocks';
import { useT } from '../i18n/i18n.js';
import { Panel, Button, Slot, Icon, SpellRing, Slider, Modal } from './primitives/index.js';
import { Grid, Square, Layers, Grid3x3, Box, Trash2, Map as MapIcon } from 'lucide-react';
import { getItemRarity } from '../data/items.js';
import { getItemSlot, getWeaponBaseDamage } from '../game/equipment.js';
import { CRATE } from '../game/crates.js';
import { WeaponLines } from './crates/weaponText.jsx';
import { relicByName, relicTier } from '../game/relics.js';
import { isForgeMaterial } from '../game/forge.js';
import { WARD_RADIUS_M } from '../game/lights.js';
import { idForBlock } from '../world/blockIds.js';
import { MAX_SIZE } from '../game/buildFootprint.js';
import { relicEffectText, TIER_NUMERAL } from './relicText.js';
import { gearStatRows } from '../game/gearCompare.js';
import { isConsumable, consumeEffect } from '../game/consumables.js';
import { notifyDenied } from './denyToast.js';
import { replayOnboardingTips } from '../game/onboardingTips.js';
import { ItemIcon } from './panels/itemUi';
import { LocaleToggle } from './LocaleToggle.jsx';

// Re-exported for the M3 loot/rarity characterization tests, which import
// getItemRarity from this module. M3-T3 routed rarity through the single registry
// in src/data/items.js (removing the local emoji-less word-match implementation),
// so this re-export now resolves to the registry — resolving the prior cross-file
// divergence with SimplifiedNPCSystem (both re-export the same registry function).
export { getItemRarity };

// Paper-doll avatar voxel-body colors (CHARACTER ART, not chrome — mirrors the
// PrimitivesShowcase inventory comp / mockup .ava). Inline hex is intentional here:
// these are sprite colors, not design-system chrome.
const AVA = {
    head: '#E8C07A',  // skin
    torso: '#6E4A30', // tunic
    belt: '#3A2A1E',
    leg: '#2F4F7E',   // trousers
    arm: '#5A3C26',
    eye: '#1B2740',
};

// Rarity tier (from getItemRarity) -> bold-flat token text color (for the inspector
// rarity label). The TILE rarity fill is handled by the <Slot rarity> primitive.
const RARITY_TEXT = {
    common: 'text-rarity-common',
    uncommon: 'text-rarity-uncommon',
    rare: 'text-rarity-rare',
    epic: 'text-rarity-epic',
    legendary: 'text-rarity-legendary',
    mythic: 'text-rarity-mythic',
};

// Paper-doll gear cell — bold-flat. Equipped -> a gold `Slot gear` with the 2-tone
// item Icon + a Remove hover overlay; empty -> an empty `Slot` with the placeholder
// Icon + label. Preserves onUnequip (click) + onHover (hover-inspect).
const PaperDollSlot = ({ label, placeholderIcon, equippedItem, onUnequip, onHover }) => {
    const t = useT();
    if (equippedItem) {
        return (
            <div
                onClick={onUnequip}
                onMouseEnter={() => onHover(equippedItem)}
                onMouseLeave={() => onHover(null)}
                className="relative group cursor-pointer select-none w-14 h-14"
            >
                <Slot gear className="w-full h-full">
                    <ItemIcon itemName={equippedItem} size={30} />
                </Slot>
                {/* Remove (unequip) hover overlay */}
                <div className="absolute inset-0 grid place-items-center rounded-md bg-danger/25 border-chrome border-danger opacity-0 group-hover:opacity-100 transition-opacity">
                    <span className="text-[9px] text-text font-bold uppercase tracking-wider">{t('ui.unequip')}</span>
                </div>
            </div>
        );
    }
    return (
        <Slot className="w-14 h-14 group">
            <div className="flex flex-col items-center justify-center gap-0.5 text-text-muted opacity-50 group-hover:opacity-80 transition-opacity">
                <Icon name={placeholderIcon} size={20} />
                <span className="text-[7px] font-bold uppercase tracking-wider">{label}</span>
            </div>
        </Slot>
    );
};

// Gear Inspector — bold-flat hover-inspect card. Shows the item's 2-tone Icon,
// name, rarity+slot label, and (for gear) the per-stat diff vs. the currently
// equipped item in the same slot. Renders inside an `inset` Panel.
// The glyph + tone per stat, keyed rather than written out four times. These used to be inline on four
// hardcoded rows, which is exactly what made adding a fifth stat — or showing one the inspected item
// lacks — require an edit nobody was going to remember to make.
const STAT_ICON = { strength: 'sword', agility: 'run', intellect: 'magic', armor: 'shield' };
const STAT_TONE = { strength: 'text-stat-atk', agility: 'text-stat-spd', intellect: 'text-spell-arcane', armor: 'text-stat-def' };

/** What an item that is not gear is for, in words, each decided by the registry the game itself reads. */
function itemUse(t, itemName) {
    if (itemName.includes('Potion')) return t('inspect.potion');
    // The consumable registry, so the XP gems read as consumables, not as blocks.
    if (isConsumable(itemName)) return t('inspect.consumable');
    if (itemName === 'chest') return t('inspect.chest');
    if (itemName === CRATE) return t('crate.use');
    if (itemName === 'lantern') return t('inspect.lantern', { m: WARD_RADIUS_M });
    // A voxel the place verb puts in the world (world/blockIds.js); Leather and the like have none.
    if (idForBlock(itemName) !== null) return isForgeMaterial(itemName) ? t('inspect.blockForge') : t('inspect.block');
    return t('inspect.noUse');
}

const GearInspector = ({ itemName, equippedGear }) => {
    const t = useT();
    const relicTiers = useGameStore((s) => s.relicTiers);
    const temper = useGameStore((s) => s.weaponTemper?.[itemName] || 0);
    const stats = EQUIPMENT_STATS[itemName];
    const slot = getItemSlot(itemName);
    const rarity = getItemRarity(itemName);
    const rarityText = RARITY_TEXT[rarity];

    if (relicByName(itemName)) {
        // A relic changes a verb rather than adding a stat, so it reads its change in words, at the tier the Forge
        // tempered it to (the tier is the relic's, worn or in the bag). The words are the relic's own share: a talent on
        // the same verb is not in them (ui/relicText.js).
        const tier = relicTier(relicTiers, itemName);
        return (
            <Panel variant="inset" className="p-3 text-center select-none" data-testid="relic-inspect">
                <div className="grid place-items-center mb-1"><ItemIcon itemName={itemName} size={36} /></div>
                <div className="font-bold text-sm text-text truncate">{itemName}</div>
                <div className={`text-[10px] font-bold capitalize mt-0.5 ${rarityText}`}>{rarity} {slot}</div>
                <div className="text-[10px] font-bold text-accent mt-0.5" data-testid="relic-tier">{t('relic.tier', { tier: TIER_NUMERAL[tier] })}</div>
                <div className="text-[10px] text-text mt-2 border-t-chrome border-ink pt-2" data-testid="relic-effect">{relicEffectText(t, itemName, tier)}</div>
            </Panel>
        );
    }

    if (!stats) {
        return (
            <Panel variant="inset" className="p-3 text-center select-none">
                <div className="grid place-items-center mb-1"><ItemIcon itemName={itemName} size={36} /></div>
                <div className="font-bold text-sm text-text truncate">{itemName}</div>
                <div className={`text-[10px] font-bold capitalize mt-0.5 ${rarityText}`}>{rarity} Item</div>
                <div className="text-[10px] text-text-muted italic mt-2 border-t-chrome border-ink pt-2" data-testid="item-use">{itemUse(t, itemName)}</div>
            </Panel>
        );
    }

    // Comparison with equipped item in the same slot
    const activeEquippedName = equippedGear[slot];
    const activeStats = activeEquippedName ? EQUIPMENT_STATS[activeEquippedName] : null;

    // Rows come from the UNION of both stat sets (game/gearCompare.js). Rendering one row per stat the
    // INSPECTED item carries — which is what this did — silently deletes every stat the swap would COST
    // you: hovering an Iron Helmet while wearing a Golden Crown showed the armor and strength gains and
    // said nothing about losing 10 intellect. See gearCompare.js for the rest of the case.
    const rows = gearStatRows(stats, activeStats);

    const renderStatDiff = ({ value, diff }) => {
        if (diff === 0) return <span className="text-text-muted">({value})</span>;
        if (diff > 0) return <span className="text-success font-bold">+{value} (+{diff} <Icon name="arrow-up" size={10} className="inline align-middle" />)</span>;
        return <span className="text-danger font-bold">+{value} ({diff} <Icon name="arrow-down" size={10} className="inline align-middle" />)</span>;
    };

    return (
        <Panel variant="inset" className="p-3 flex flex-col gap-2 select-none">
            {/* Header info */}
            <div className="text-center pb-2 border-b-chrome border-ink">
                <div className="grid place-items-center mb-1"><ItemIcon itemName={itemName} size={42} /></div>
                <div className="font-bold text-sm text-text truncate">{itemName}</div>
                <div className={`text-[9px] uppercase tracking-widest font-bold ${rarityText}`}>{rarity} {slot}</div>
            </div>

            <WeaponLines name={itemName} temper={temper} className="text-xs text-center" />

            {/* Attributes List */}
            <div className="space-y-1 mt-1 text-xs">
                {rows.map(({ key, value, active, diff }) => (
                    <div key={key} className="flex justify-between" data-testid={`gear-stat-${key}`}>
                        <span className="text-text-muted flex items-center gap-1">
                            <Icon name={STAT_ICON[key] || 'sparkles'} size={14} className={STAT_TONE[key] || 'text-text-muted'} /> {t(`stat.${key}`)}:
                        </span>
                        <span className="tabular-nums" data-diff={diff} data-active={active}>{renderStatDiff({ value, diff })}</span>
                    </div>
                ))}
            </div>

            {/* Compare Gear warning */}
            {activeEquippedName && activeEquippedName !== itemName && (
                <div className="text-[8px] text-text-muted text-center italic border-t-chrome border-ink pt-1.5 mt-1">
                    Compared against equipped: <span className="font-semibold text-text">{activeEquippedName}</span>
                </div>
            )}
        </Panel>
    );
};

export const Inventory = ({ onClose }) => {
    const gameState = useGameStore(useShallow(state => ({
        inventory: state.inventory,
        removeFromInventory: state.removeFromInventory,
        setSelectedBlock: state.setSelectedBlock,
        selectedBlock: state.selectedBlock,
        equipment: state.equipment || { head: null, chest: null, boots: null, weapon: null, offhand: null, relic: null },
        equipItem: state.equipItem,
        unequipItem: state.unequipItem,
        getEffectiveAttributes: state.getEffectiveAttributes,
        getPlayerLevel: state.getPlayerLevel,
        // A subscription so the combat readout re-derives when the level, and with it the stats, changes.
        level: state.level,
        weaponTemper: state.weaponTemper
    })));

    const [hoveredItem, setHoveredItem] = React.useState(null);
    const t = useT();

    // isConsumable / consumeEffect are the PURE exact-name registry (game/consumables.js). Exact match
    // (not substring) so equippable 'Diamond Sword'/'Diamond Helmet'/etc never read as the raw 'Diamond'
    // gem -> no "Use" button, no XP-grant-and-destroy on gear (the consume-trap bug).
    const handleConsume = (e, item) => {
        e.stopPropagation();
        const fx = consumeEffect(item);
        if (!fx) return; // not a consumable (e.g. equippable gear) -> never consume/destroy it
        const s = useGameStore.getState();
        // A potion whose every effect the cap would clamp away is refused, not spent for nothing.
        if (!fx.xp && (!fx.heal || s.playerHealth >= s.maxHealth) && (!fx.mana || s.mana >= s.maxMana)) {
            notifyDenied('already-full');
            return;
        }
        if (fx.heal && s.healPlayer) s.healPlayer(fx.heal);
        if (fx.mana && s.restoreMana) s.restoreMana(fx.mana);
        if (fx.xp && GameMethods.grantXP) GameMethods.grantXP(fx.xp, item);
        gameState.removeFromInventory(item, 1);
    };

    const handleEquip = (itemName) => {
        const slot = getItemSlot(itemName);
        if (slot && gameState.equipItem) {
            gameState.equipItem(slot, itemName);
        }
    };

    const handleUnequip = (slot) => {
        if (gameState.unequipItem) {
            gameState.unequipItem(slot);
        }
    };

    // Calculate dynamic stats sheets
    const effective = gameState.getEffectiveAttributes ? gameState.getEffectiveAttributes() : { strength: 10, agility: 10, intellect: 10, armor: 0 };
    const playerLevel = gameState.getPlayerLevel ? gameState.getPlayerLevel() : 1;
    
    // Weapon base damage
    const equippedWeapon = gameState.equipment?.weapon;
    const baseWeaponDmg = getWeaponBaseDamage(equippedWeapon, gameState.weaponTemper);

    const meleeDmg = Math.round(baseWeaponDmg + effective.strength * 1.5);
    const critChance = Math.min(75, Math.round((0.05 + effective.agility * 0.005) * 100));
    const armorMitigation = Math.round((effective.armor / (effective.armor + 100)) * 100);
    const spellDmgMultiplier = 1.0 + (effective.intellect * 0.02);
    const spellDmg = Math.round(20 * spellDmgMultiplier);
    const speedBonus = Math.round(effective.agility * 2);

    const slotsUsed = Object.values(gameState.inventory.blocks).filter(v => v > 0).length;

    return (
        <Modal testId="inventory-modal" label={t('ui.inventory')} className="absolute inset-0 bg-ink/75 grid place-items-center z-50 select-none animate-fade-in" onClose={onClose}>
            <Panel
                variant="raise"
                shadow="shadow-elev-xl"
                className="w-[884px] max-w-[95vw] max-h-[90vh] flex flex-col overflow-hidden p-0"
                onClick={e => e.stopPropagation()}
            >
                {/* Header bar */}
                <div className="flex-none flex items-center justify-between px-5 py-4 bg-panel-raise border-b-chrome border-ink">
                    <div className="flex items-baseline gap-3">
                        <span className="font-display text-xxl tracking-wide">{t('ui.inventory')}</span>
                        <span className="text-xs font-bold tracking-[2px] uppercase text-accent">{t('ui.backpack')} · {t('ui.level_short')} {playerLevel}</span>
                    </div>
                    <Button variant="ghost" size="icon" text="text-text-muted" aria-label={t('ui.close')} onClick={onClose} className="w-9 h-9">
                        <Icon name="close" size={18} />
                    </Button>
                </div>

                {/* Body — 3 columns: paper doll · live inspect + combat · item grid */}
                <div className="min-h-0 grid grid-cols-3 gap-4 px-5 pt-5 pb-5 h-[440px]">
                    {/* ── Column 1: paper-doll well + gear slots + core attributes ── */}
                    <div className="flex flex-col gap-3 overflow-y-auto">
                        {/* Avatar well */}
                        <Panel variant="inset" bg="bg-well" className="relative h-[160px] grid place-items-center overflow-hidden flex-none">
                            <div className="relative w-24 h-[150px] scale-90">
                                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[46px] h-[46px] rounded-md" style={{ background: AVA.head }}>
                                    <div className="absolute top-5 left-3.5 w-[7px] h-[9px] rounded-sm" style={{ background: AVA.eye }} />
                                    <div className="absolute top-5 right-3.5 w-[7px] h-[9px] rounded-sm" style={{ background: AVA.eye }} />
                                </div>
                                <div className="absolute top-[54px] left-1.5 w-[18px] h-12 rounded-md" style={{ background: AVA.arm }} />
                                <div className="absolute top-[54px] right-1.5 w-[18px] h-12 rounded-md" style={{ background: AVA.arm }} />
                                <div className="absolute top-12 left-1/2 -translate-x-1/2 w-[60px] h-16 rounded-md" style={{ background: AVA.torso }} />
                                <div className="absolute top-[104px] left-1/2 -translate-x-1/2 w-[62px] h-3" style={{ background: AVA.belt }} />
                                <div className="absolute top-[116px] left-[18px] w-6 h-[34px] rounded-md" style={{ background: AVA.leg }} />
                                <div className="absolute top-[116px] right-[18px] w-6 h-[34px] rounded-md" style={{ background: AVA.leg }} />
                            </div>
                        </Panel>

                        {/* Gear slots */}
                        <div>
                            <h3 className="font-display text-xs font-bold text-text-muted uppercase tracking-[2px] mb-2 text-center">{t('panel.gearSlots')}</h3>
                            <div className="flex flex-col gap-2 items-center">
                                {/* Head Slot */}
                                <PaperDollSlot
                                    label="Head"
                                    placeholderIcon="helmet"
                                    equippedItem={gameState.equipment?.head}
                                    onUnequip={() => handleUnequip('head')}
                                    onHover={setHoveredItem}
                                />
                                <div className="flex gap-2 w-full justify-center">
                                    {/* Weapon Slot */}
                                    <PaperDollSlot
                                        label="Main"
                                        placeholderIcon="sword"
                                        equippedItem={gameState.equipment?.weapon}
                                        onUnequip={() => handleUnequip('weapon')}
                                        onHover={setHoveredItem}
                                    />
                                    {/* Chest Slot */}
                                    <PaperDollSlot
                                        label="Chest"
                                        placeholderIcon="chest"
                                        equippedItem={gameState.equipment?.chest}
                                        onUnequip={() => handleUnequip('chest')}
                                        onHover={setHoveredItem}
                                    />
                                    {/* Off-Hand Slot */}
                                    <PaperDollSlot
                                        label="Off"
                                        placeholderIcon="shield"
                                        equippedItem={gameState.equipment?.offhand}
                                        onUnequip={() => handleUnequip('offhand')}
                                        onHover={setHoveredItem}
                                    />
                                </div>
                                <div className="flex gap-2 w-full justify-center">
                                    {/* Boots Slot */}
                                    <PaperDollSlot
                                        label="Boots"
                                        placeholderIcon="boots"
                                        equippedItem={gameState.equipment?.boots}
                                        onUnequip={() => handleUnequip('boots')}
                                        onHover={setHoveredItem}
                                    />
                                    {/* Relic Slot: one relic, which changes an Aspect verb (game/relics.js) */}
                                    <div data-testid="relic-slot">
                                        <PaperDollSlot
                                            label="Relic"
                                            placeholderIcon="pendant"
                                            equippedItem={gameState.equipment?.relic}
                                            onUnequip={() => handleUnequip('relic')}
                                            onHover={setHoveredItem}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                    </div>

                    {/* ── Column 2: live inspect card + combat stats ── */}
                    <div className="flex flex-col gap-3 overflow-hidden">
                        {/* Live inspect */}
                        <div className="flex-1 flex flex-col justify-center min-h-0 overflow-y-auto">
                            {hoveredItem ? (
                                <GearInspector itemName={hoveredItem} equippedGear={gameState.equipment} />
                            ) : (
                                <Panel variant="inset" className="text-center p-4">
                                    <div className="grid place-items-center mb-2 text-text-muted opacity-40"><Icon name="upgrade" size={32} /></div>
                                    <div className="text-xs text-text-muted font-semibold">{t('panel.gearHint')}</div>
                                </Panel>
                            )}
                        </div>

                        {/* Combat stats */}
                        <Panel variant="base" bg="bg-slot" className="px-4 py-3 flex-none">
                            <h4 className="font-display text-[10px] font-bold text-accent uppercase tracking-[2px] mb-2">{t('panel.combatStats')}</h4>
                            <div className="space-y-1.5 text-xs">
                                <div className="flex items-center gap-2"><Icon name="sword" size={16} className="text-stat-atk flex-none" /><span className="flex-1 text-text-muted">{t('stat.physicalHit')}</span><span className="font-bold tabular-nums">{meleeDmg} DMG</span></div>
                                <div className="flex items-center gap-2"><Icon name="force" size={16} className="text-stat-crit flex-none" /><span className="flex-1 text-text-muted">{t('stat.critStrike')}</span><span className="font-bold tabular-nums">{critChance}%</span></div>
                                <div className="flex items-center gap-2"><Icon name="shield" size={16} className="text-stat-def flex-none" /><span className="flex-1 text-text-muted">{t('stat.mitigation')}</span><span className="font-bold tabular-nums">-{armorMitigation}%</span></div>
                                <div className="flex items-center gap-2"><Icon name="magic" size={16} className="text-spell-arcane flex-none" /><span className="flex-1 text-text-muted">{t('stat.spellPower')}</span><span className="font-bold tabular-nums">{spellDmg} DMG</span></div>
                                <div className="flex items-center gap-2"><Icon name="run" size={16} className="text-stat-spd flex-none" /><span className="flex-1 text-text-muted">{t('stat.moveVelocity')}</span><span className="font-bold tabular-nums">+{speedBonus}%</span></div>
                            </div>
                        </Panel>
                    </div>

                    {/* ── Column 3: item bag grid ── */}
                    <div className="flex flex-col overflow-hidden">
                        <div className="font-display text-sm font-bold tracking-[2px] uppercase text-text-muted mb-2.5 flex items-baseline justify-between">
                            <span>{t('ui.items')}</span>
                            <span className="tabular-nums text-accent text-xs">{slotsUsed} Slots</span>
                        </div>

                        {/* Grid scroll */}
                        <div className="flex-1 overflow-y-auto grid grid-cols-4 gap-2 pr-1 content-start">
                            {Object.entries(gameState.inventory.blocks).map(([type, count]) => {
                                if (count <= 0) return null;
                                const isEquip = getItemSlot(type) !== null;
                                const rarity = getItemRarity(type);

                                return (
                                    <div
                                        key={type}
                                        onMouseEnter={() => setHoveredItem(type)}
                                        onMouseLeave={() => setHoveredItem(null)}
                                        onClick={(e) => {
                                            // A tap acts on what the item is: gear is worn, a potion is drunk, a block
                                            // becomes the build block. Anything else (a gem, a forge material) only
                                            // shows its card, so a tap never selects an item that cannot be placed.
                                            if (type === CRATE) {
                                                const s = useGameStore.getState();
                                                s.setShowInventory(false);
                                                s.setShowCrates(true);
                                            } else if (isEquip) handleEquip(type);
                                            else if (isConsumable(type)) handleConsume(e, type);
                                            else if (idForBlock(type) !== null) {
                                                gameState.setSelectedBlock(type);
                                                onClose();
                                            } else setHoveredItem(type);
                                        }}
                                        className="relative group cursor-pointer"
                                        title={type}
                                    >
                                        <Slot rarity={rarity} className="w-full">
                                            <ItemIcon itemName={type} size={34} />
                                            {/* Quantity badge */}
                                            {count > 1 && (
                                                <span className="absolute bottom-1 right-1.5 text-[12px] font-bold text-text tabular-nums" style={{ textShadow: '0 1px 2px #000' }}>
                                                    {count}
                                                </span>
                                            )}
                                        </Slot>

                                        {/* Consumable "Use" overlay button */}
                                        {isConsumable(type) && (
                                            <div className="absolute top-0.5 right-0.5 z-10">
                                                <Button
                                                    variant="primary"
                                                    size={null}
                                                    onClick={(e) => handleConsume(e, type)}
                                                    className="gap-2 text-[8px] px-1.5 py-0.5 leading-none"
                                                >
                                                    Use
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        {/* The Equip CTA that used to sit here was DELETED, not repaired. Its enable condition
                            was `hoveredItem`, which the bag tile nulls on mouseleave -- and the button was a
                            sibling outside every tile, so the pointer had to leave a tile to reach it and the
                            mouseleave setState committed before it arrived. There is no pointer path that is over
                            a tile and over the button at once, so it was permanently disabled: a native disabled
                            button is neither clickable nor tab-focusable, and on touch onMouseEnter never fires
                            at all. It was also redundant -- the tile's own onClick equips, which the footer tip
                            has always told the player. A control that cannot be enabled is worse than no control,
                            and the action it offered is still there in one fewer step. */}
                    </div>
                </div>

                {/* Footer Tip */}
                <div className="flex-none text-[10px] text-text-muted uppercase tracking-widest text-center border-t-chrome border-ink px-5 py-2 bg-panel-inset empty:hidden">
                    {t('panel.footer.gear')}
                </div>
            </Panel>
        </Modal>
    );
};


export const MagicSystem = ({ onClose }) => {
    const t = useT();
    // `spell` keys the bold-flat SpellRing comp (color via --ui-spell-<spell>); `icon`
    // keys the 2-tone game-icon. Each ring's color IS the spell's MAGIC color.
    const spells = [
        { name: 'Fireball', spell: 'fire', icon: 'fire', key: '1', damage: 50, mana: 15, description: 'Launches a fiery projectile that burns on impact' },
        { name: 'Iceball', spell: 'ice', icon: 'ice', key: '2', damage: 40, mana: 12, description: 'Freezes and slows enemies on impact' },
        { name: 'Lightning', spell: 'lightning', icon: 'lightning', key: '3', damage: 75, mana: 25, description: 'Fast electric strike that chains to nearby enemies' },
        { name: 'Arcane', spell: 'arcane', icon: 'magic', key: '4', damage: 60, mana: 18, description: 'Mystical blast that pierces through enemies' },
    ];

    return (
        <Modal testId="magic-panel" className="absolute inset-0 bg-ink/75 grid place-items-center z-50 select-none animate-fade-in" label={t('panel.magicSpells')} onClose={onClose}>
            <Panel
                variant="raise"
                shadow="shadow-elev-xl"
                className="w-[440px] max-w-[95vw] max-h-[90vh] flex flex-col overflow-hidden p-0"
                onClick={e => e.stopPropagation()}
            >
                {/* Header bar */}
                <div className="flex-none flex items-center justify-between px-5 py-4 bg-panel-raise border-b-chrome border-ink">
                    <div className="flex items-center gap-3">
                        <Icon name="magic" size={26} className="text-spell-arcane" />
                        <span className="font-display text-xxl tracking-wide">{t('panel.magicSpells')}</span>
                    </div>
                    <Button variant="ghost" size="icon" text="text-text-muted" aria-label={t('ui.close')} onClick={onClose} className="w-9 h-9">
                        <Icon name="close" size={18} />
                    </Button>
                </div>

                {/* Body — spell rows */}
                <div className="min-h-0 overflow-y-auto flex flex-col gap-3 px-5 pt-5 pb-5">
                    {spells.map((spell, i) => (
                        <Panel
                            key={i}
                            variant="inset"
                            bg="bg-slot"
                            text={`text-spell-${spell.spell}`}
                            className="flex items-center gap-4 p-3"
                        >
                            <SpellRing spell={spell.spell} keyLabel={spell.key} size={52} className="flex-none">
                                <Icon name={spell.icon} size={28} />
                            </SpellRing>
                            <div className="flex-1 min-w-0">
                                <div className="font-display font-bold tracking-wide text-text">{spell.name}</div>
                                <div className="text-xs text-text-muted leading-tight">{spell.description}</div>
                                <div className="flex gap-4 text-xs mt-1.5">
                                    <span className="flex items-center gap-1 text-stat-atk font-bold tabular-nums">
                                        <Icon name="sword" size={13} className="flex-none" />{spell.damage} DMG
                                    </span>
                                    <span className="flex items-center gap-1 text-spell-ice font-bold tabular-nums">
                                        <Icon name="mana" size={13} className="flex-none" />{spell.mana} MP
                                    </span>
                                </div>
                            </div>
                        </Panel>
                    ))}
                </div>

                {/* Footer Tip */}
                <div className="flex-none text-[10px] text-text-muted uppercase tracking-widest text-center border-t-chrome border-ink px-5 py-2 bg-panel-inset empty:hidden">
                    {t('panel.footer.spells')}
                </div>
            </Panel>
        </Modal>
    );
};

const SLIDER_MAX = 10;

export const BuildingTools = React.memo(({ onClose }) => {
    const gameState = useGameStore(useShallow(state => ({ selectedBlock: state.selectedBlock })));
    // The store holds the mode and size, so the panel opens on what the player picked last.
    const { buildingMode: selectedTool, buildSize, setBuildingMode: setSelectedTool, setBuildSize } = useGameStore(useShallow((state) => ({
        buildingMode: state.buildingMode, buildSize: state.buildSize, setBuildingMode: state.setBuildingMode, setBuildSize: state.setBuildSize,
    })));

    const t = useT();
    // Each label says the size its tool builds at, and the slider ends at the picked tool's largest: a footprint is
    // capped at MAX_CELLS (game/buildFootprint.js), so a label read off the slider alone promised a 10x10x10 cube that
    // built 4x4x4. The store keeps the size the player slid to, for the tools that reach it.
    const sizeOf = (id) => Math.max(1, Math.min(buildSize, MAX_SIZE[id] ?? 1, SLIDER_MAX));
    const n = { wall: sizeOf('wall'), floor: sizeOf('floor'), cube: sizeOf('cube'), delete: sizeOf('delete') };
    // ToolIcon = lucide chrome glyph per build mode (app-chrome, not game-icon content).
    const tools = [
        { id: 'single', name: 'Single Block', ToolIcon: Square, description: 'Place one block at a time' },
        { id: 'wall', name: 'Wall Builder', ToolIcon: Layers, description: `Build ${n.wall}-high walls` },
        { id: 'floor', name: 'Floor Builder', ToolIcon: Grid3x3, description: `Create ${n.floor}x${n.floor} floors` },
        { id: 'cube', name: 'Cube Builder', ToolIcon: Box, description: `Build ${n.cube}x${n.cube}x${n.cube} cubes` },
        { id: 'delete', name: 'Delete Tool', ToolIcon: Trash2, description: `Remove the blocks you placed, ${n.delete}x${n.delete}x${n.delete}` },
    ];

    return (
        <Modal testId="building-panel" className="absolute inset-0 bg-ink/75 grid place-items-center z-50 select-none animate-fade-in" label="Building Tools" onClose={onClose}>
            <Panel
                variant="raise"
                shadow="shadow-elev-xl"
                className="w-[480px] max-w-[95vw] max-h-[90vh] flex flex-col overflow-hidden p-0"
                onClick={e => e.stopPropagation()}
            >
                {/* Header bar */}
                <div className="flex-none flex items-center justify-between px-5 py-4 bg-panel-raise border-b-chrome border-ink">
                    <div className="flex items-center gap-3">
                        <Grid width={26} height={26} strokeWidth={2.5} className="text-accent" aria-hidden />
                        <span className="font-display text-xxl tracking-wide">{t('panel.buildingTools')}</span>
                    </div>
                    <Button variant="ghost" size="icon" text="text-text-muted" aria-label={t('ui.close')} onClick={onClose} className="w-9 h-9">
                        <Icon name="close" size={18} />
                    </Button>
                </div>

                {/* Body */}
                <div className="min-h-0 overflow-y-auto flex flex-col gap-4 px-5 pt-5 pb-5">
                    {/* Size Slider */}
                    <Panel variant="inset" bg="bg-slot" className="p-3">
                        <div className="flex justify-between items-center mb-2">
                            <span className="font-display text-xs font-bold tracking-[2px] uppercase text-text-muted">{t('panel.buildSize')}</span>
                            <span data-testid="build-size" className="font-display font-bold text-accent tabular-nums text-lg">{sizeOf(selectedTool)}</span>
                        </div>
                        <Slider
                            min="1"
                            max={String(Math.min(SLIDER_MAX, MAX_SIZE[selectedTool] ?? 1))}
                            value={sizeOf(selectedTool)}
                            onChange={(e) => setBuildSize(parseInt(e.target.value))}
                            className="w-full"
                            aria-label={t('a11y.buildSize')}
                        />
                    </Panel>

                    {/* Tool Selection */}
                    <div className="grid grid-cols-2 gap-3">
                        {tools.map((tool) => {
                            const isSelected = selectedTool === tool.id;
                            return (
                                <button
                                    key={tool.id}
                                    type="button"
                                    aria-pressed={isSelected}
                                    onClick={() => setSelectedTool(tool.id)}
                                    className={`text-left rounded-md border-chrome p-3 transition-colors ${isSelected ? 'border-accent bg-slot' : 'border-ink bg-panel-inset hover:bg-slot'}`}
                                >
                                    <div className="flex items-center gap-2.5">
                                        <Slot selected={isSelected} className="w-11 h-11 flex-none">
                                            <tool.ToolIcon width={22} height={22} strokeWidth={2.5} className={isSelected ? 'text-accent' : 'text-text-muted'} aria-hidden />
                                        </Slot>
                                        <div className="min-w-0">
                                            <div className="font-display font-bold text-sm text-text leading-tight">{tool.name}</div>
                                            <div className="text-[11px] text-text-muted leading-tight">{tool.description}</div>
                                        </div>
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    {/* Selected Block Preview */}
                    <Panel variant="inset" bg="bg-slot" className="p-3 flex items-center gap-3">
                        <div
                            className="w-10 h-10 rounded-sm border-chrome border-ink flex-none"
                            style={{ backgroundColor: BLOCK_TYPES[gameState.selectedBlock]?.color || '#567C35' }}
                        />
                        <div>
                            <div className="font-display text-[10px] font-bold text-accent uppercase tracking-[2px]">{t('panel.selectedBlock')}</div>
                            <div className="font-bold text-text">{BLOCK_TYPES[gameState.selectedBlock]?.name || gameState.selectedBlock}</div>
                        </div>
                    </Panel>
                </div>

                {/* Footer Tip */}
                <div className="flex-none text-[10px] text-text-muted uppercase tracking-widest text-center border-t-chrome border-ink px-5 py-2 bg-panel-inset empty:hidden">
                    {t('panel.footer.build')}
                </div>
            </Panel>
        </Modal>
    );
});

export const SettingsPanel = React.memo(({ onClose, showStats, setShowStats, onOpenWorldManager, onOpenFriends, onOpenCredits }) => {
    const gameState = useGameStore(useShallow(state => ({
        lookSensitivity: state.lookSensitivity, setLookSensitivity: state.setLookSensitivity,
        juiceIntensity: state.juiceIntensity, setJuiceIntensity: state.setJuiceIntensity,
        frameCap: state.frameCap, setFrameCap: state.setFrameCap,
        sfxVolume: state.sfxVolume, setSfxVolume: state.setSfxVolume,
        musicVolume: state.musicVolume, setMusicVolume: state.setMusicVolume,
        masterMuted: state.masterMuted, setMasterMuted: state.setMasterMuted,
    })));
    const t = useT();
    return (
        <Modal testId="settings-panel" className="absolute inset-0 bg-ink/75 grid place-items-center z-50 select-none animate-fade-in" label="Settings" onClose={onClose}>
            <Panel
                variant="raise"
                shadow="shadow-elev-xl"
                className="w-[380px] max-w-[95vw] max-h-[90vh] flex flex-col overflow-hidden p-0"
                onClick={e => e.stopPropagation()}
            >
                {/* Header bar */}
                <div className="flex-none flex items-center justify-between px-5 py-4 bg-panel-raise border-b-chrome border-ink">
                    <div className="flex items-center gap-3">
                        <Icon name="settings" size={26} className="text-accent" />
                        <span className="font-display text-xxl tracking-wide">{t('ui.settings')}</span>
                    </div>
                    <Button variant="ghost" size="icon" text="text-text-muted" aria-label={t('ui.close')} onClick={onClose} className="w-9 h-9">
                        <Icon name="close" size={18} />
                    </Button>
                </div>

                {/* Body */}
                <div className="min-h-0 overflow-y-auto flex flex-col gap-3 px-5 pt-5 pb-5">
                    {/* Show Stats toggle */}
                    <Panel variant="inset" bg="bg-slot" className="flex items-center justify-between px-3 py-2.5">
                        <span className="font-bold text-text">Show Stats (F3)</span>
                        <Button
                            variant={showStats ? 'primary' : 'secondary'}
                            size="sm"
                            onClick={() => setShowStats(!showStats)}
                            className="min-w-[64px]"
                        >
                            {showStats ? t('ui.on') : t('ui.off')}
                        </Button>
                    </Panel>

                    {/* Look Sensitivity (mouse pointerSpeed + touch drag-look) */}
                    <Panel variant="inset" bg="bg-slot" className="p-3">
                        <div className="flex justify-between items-center mb-2">
                            <span className="font-display text-xs font-bold tracking-[2px] uppercase text-text-muted">{t('panel.lookSensitivity')}</span>
                            <span className="font-display font-bold text-accent tabular-nums text-lg">{(gameState.lookSensitivity ?? 1).toFixed(1)}</span>
                        </div>
                        <Slider
                            min="0.3"
                            max="2.5"
                            step="0.1"
                            value={gameState.lookSensitivity ?? 1}
                            onChange={(e) => gameState.setLookSensitivity(parseFloat(e.target.value))}
                            className="w-full"
                            aria-label={t('a11y.lookSensitivity')}
                        />
                    </Panel>

                    {/* Feedback Intensity (M3 #3: the M1 juiceIntensity dial -- screenshake + hitstop
                        strength; 0 = calm / reduced-motion, 100% = full punch. The a11y win the audit flagged). */}
                    <Panel variant="inset" bg="bg-slot" className="p-3">
                        <div className="flex justify-between items-center mb-2">
                            <span className="font-display text-xs font-bold tracking-[2px] uppercase text-text-muted">{t('panel.feedbackIntensity')}</span>
                            <span className="font-display font-bold text-accent tabular-nums text-lg">{Math.round((gameState.juiceIntensity ?? 1) * 100)}%</span>
                        </div>
                        <Slider
                            min="0"
                            max="1"
                            step="0.05"
                            value={gameState.juiceIntensity ?? 1}
                            onChange={(e) => gameState.setJuiceIntensity(parseFloat(e.target.value))}
                            className="w-full"
                            aria-label={t('a11y.feedbackIntensity')}
                        />
                    </Panel>

                    {/* Reduced Motion toggle (M3 #3): an explicit a11y switch -- ON pins the feedback dial
                        to 0 (no shake/hitstop), OFF restores full. The OS prefers-reduced-motion default is
                        auto-applied at mount (App); this is the discoverable in-game override. */}
                    <Panel variant="inset" bg="bg-slot" className="flex items-center justify-between px-3 py-2.5">
                        <span className="font-bold text-text">{t('panel.reducedMotion')}</span>
                        <Button
                            variant={(gameState.juiceIntensity ?? 1) === 0 ? 'primary' : 'secondary'}
                            size="sm"
                            onClick={() => gameState.setJuiceIntensity((gameState.juiceIntensity ?? 1) === 0 ? 1 : 0)}
                            className="min-w-[64px]"
                        >
                            {(gameState.juiceIntensity ?? 1) === 0 ? t('ui.on') : t('ui.off')}
                        </Button>
                    </Panel>

                    {/* Frame Rate (perf plan 2026-09-23, Task 4): 60 by default — an uncapped loop on a 120 Hz laptop does
                        twice the GPU work for little a player sees. Unlimited follows the display. */}
                    <Panel variant="inset" bg="bg-slot" className="flex items-center justify-between px-3 py-2.5">
                        <span className="font-bold text-text">{t('panel.frameRate')}</span>
                        <Button
                            variant={(gameState.frameCap ?? 60) === 0 ? 'secondary' : 'primary'}
                            size="sm"
                            onClick={() => gameState.setFrameCap((gameState.frameCap ?? 60) === 0 ? 60 : 0)}
                            className="min-w-[96px]"
                            aria-label={t('a11y.frameRate')}
                            data-testid="frame-cap-toggle"
                        >
                            {(gameState.frameCap ?? 60) === 0 ? t('panel.frameRateUncapped') : t('panel.frameRateCapped')}
                        </Button>
                    </Panel>

                    {/* The button names the other language, written in that language, so a player who cannot read the
                        current one can still find their own. */}
                    <Panel variant="inset" bg="bg-slot" className="flex items-center justify-between px-3 py-2.5">
                        <span className="font-bold text-text">{t('panel.language')}</span>
                        <LocaleToggle className="min-w-[96px]" />
                    </Panel>

                    {/* SFX Volume (M3 #3: drives the WebAudio master-bus gain; 0% = silent SFX). Music
                        volume + master mute are the sibling panels below (both shipped). */}
                    <Panel variant="inset" bg="bg-slot" className="p-3">
                        <div className="flex justify-between items-center mb-2">
                            <span className="font-display text-xs font-bold tracking-[2px] uppercase text-text-muted">{t('panel.soundEffects')}</span>
                            <span className="font-display font-bold text-accent tabular-nums text-lg">{Math.round((gameState.sfxVolume ?? 1) * 100)}%</span>
                        </div>
                        <Slider
                            min="0"
                            max="1"
                            step="0.05"
                            value={gameState.sfxVolume ?? 1}
                            onChange={(e) => gameState.setSfxVolume(parseFloat(e.target.value))}
                            className="w-full"
                            aria-label={t('a11y.soundEffects')}
                        />
                    </Panel>

                    {/* Music Volume (M3 #3 S3b: scales the ElevenLabs music crossfade target). */}
                    <Panel variant="inset" bg="bg-slot" className="p-3">
                        <div className="flex justify-between items-center mb-2">
                            <span className="font-display text-xs font-bold tracking-[2px] uppercase text-text-muted">{t('ui.music')}</span>
                            <span className="font-display font-bold text-accent tabular-nums text-lg">{Math.round((gameState.musicVolume ?? 1) * 100)}%</span>
                        </div>
                        <Slider
                            min="0"
                            max="1"
                            step="0.05"
                            value={gameState.musicVolume ?? 1}
                            onChange={(e) => gameState.setMusicVolume(parseFloat(e.target.value))}
                            className="w-full"
                            aria-label={t('a11y.musicVolume')}
                        />
                    </Panel>

                    {/* Master Mute (M3 #3 S3b): one switch silences BOTH the SFX bus AND the music. */}
                    <Panel variant="inset" bg="bg-slot" className="flex items-center justify-between px-3 py-2.5">
                        <span className="font-bold text-text">{t('panel.muteAll')}</span>
                        <Button
                            variant={gameState.masterMuted ? 'primary' : 'secondary'}
                            size="sm"
                            onClick={() => gameState.setMasterMuted(!gameState.masterMuted)}
                            className="min-w-[64px]"
                        >
                            {gameState.masterMuted ? t('ui.on') : t('ui.off')}
                        </Button>
                    </Panel>

                    <hr className="border-ink border-t-chrome my-1" />

                    {/* M6 onboarding recall: re-show the goal/loop tips (the boot toast is localStorage-once,
                        dead for returning players). Close the panel first so the toasts are visible. */}
                    <Button
                        variant="secondary"
                        size="md"
                        onClick={() => { onClose(); replayOnboardingTips(useGameStore.getState().addNotification); }}
                        className="w-full gap-2"
                    >
                        <Icon name="compass" size={18} className="flex-none" /> How to Play
                    </Button>

                    {onOpenFriends && (
                        <Button variant="secondary" size="md" onClick={onOpenFriends} className="w-full gap-2" data-testid="settings-friends">
                            <Icon name="heart" size={18} className="flex-none" /> {t('menu.friends')}
                        </Button>
                    )}
                    {onOpenWorldManager && (
                        <Button
                            variant="secondary"
                            size="md"
                            onClick={onOpenWorldManager}
                            className="w-full gap-2"
                        >
                            <MapIcon width={18} height={18} strokeWidth={2.5} aria-hidden /> Manage Worlds
                        </Button>
                    )}
                    {onOpenCredits && (
                        <Button
                            variant="secondary"
                            size="md"
                            onClick={onOpenCredits}
                            className="w-full gap-2"
                        >
                            <Icon name="heart" size={18} className="flex-none" /> {t('credits.button')}
                        </Button>
                    )}
                    <Button
                        variant="primary"
                        size="md"
                        onClick={onClose}
                        className="w-full"
                        data-testid="settings-resume"
                    >
                        Resume Game
                    </Button>
                </div>

                {/* Footer Tip */}
                <div className="flex-none text-[10px] text-text-muted uppercase tracking-widest text-center border-t-chrome border-ink px-5 py-2 bg-panel-inset empty:hidden">
                    {t('panel.footer.settings')}
                </div>
            </Panel>
        </Modal>
    );
});
