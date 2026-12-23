import React from 'react';
import { GameMethods } from '../GameMethods';
import { useGameStore, EQUIPMENT_STATS } from '../store/useGameStore';
import { useShallow } from 'zustand/react/shallow';
import { BLOCK_TYPES } from '../world/Blocks';
import { useT } from '../i18n/i18n.js';
import { itemName as nameOf } from '../i18n/names.js';
import { Panel, Button, Slot, Icon, SpellRing, Slider, Modal, Toast } from './primitives/index.js';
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
import { replayOnboardingTips } from '../game/onboardingTips.js';
import { castNumbers } from '../utils/spellCast.js';
import { SPELL_ORDER, spellLabelKey } from '../input/spellPicker.js';
import { ItemIcon } from './panels/itemUi';
import './panels/panelStrings.js';
import { LocaleToggle } from './LocaleToggle.jsx';
import { useHudMode } from './hudLayout.js';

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

// The six places a piece is worn. `at` hangs it where it goes on the body, when there is room to draw one.
const WORN = [
    { slot: 'head', icon: 'helmet', at: 'col-start-2' },
    { slot: 'relic', icon: 'pendant' },
    { slot: 'weapon', icon: 'sword' },
    { slot: 'chest', icon: 'chest' },
    { slot: 'offhand', icon: 'shield' },
    { slot: 'boots', icon: 'boots', at: 'col-start-2' },
];

// One of them: the piece worn there, or the empty place with its name. A mouse reads what a click will do on hover; a
// finger reads it on the card's button.
const WornSlot = ({ slot, icon, item, size, tapped, onPress, hover }) => {
    const t = useT();
    if (!item) {
        return (
            <Slot className={size}>
                <div className="flex flex-col items-center justify-center gap-0.5 text-text-muted opacity-60">
                    <Icon name={icon} size={20} />
                    <span className="text-[9px] font-bold leading-none">{t(`slot.${slot}`)}</span>
                </div>
            </Slot>
        );
    }
    return (
        <div onClick={onPress} {...hover} className={`relative group cursor-pointer select-none ${size}`}>
            <Slot gear selected={tapped} className="w-full h-full">
                <ItemIcon itemName={item} size={30} />
            </Slot>
            <div className="absolute inset-0 grid place-items-center rounded-md bg-danger/25 border-chrome border-danger opacity-0 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity">
                <span className="text-[9px] text-text font-bold uppercase tracking-wider">{t('ui.unequip')}</span>
            </div>
        </div>
    );
};

// The card about one item: its name, what it is, and either what it is for or, for gear, each stat against the piece worn
// in the same place. `compact` lays its head on one line, where the card has a phone's strip and not a column.
const ItemHead = ({ itemName, kind, compact, size = 36 }) => {
    const t = useT();
    const rarity = getItemRarity(itemName);
    return (
        <div className={compact ? 'flex items-center gap-3 text-left' : 'text-center'}>
            <div className={compact ? 'flex-none' : 'grid place-items-center mb-1'}><ItemIcon itemName={itemName} size={size} /></div>
            <div className="min-w-0">
                <div className="font-bold text-sm text-text truncate">{nameOf(t, itemName)}</div>
                <div className={`text-[10px] font-bold mt-0.5 ${RARITY_TEXT[rarity]}`}>{t('inspect.kind', { rarity: t(`rarity.${rarity}`), kind: t(kind) })}</div>
            </div>
        </div>
    );
};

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

const GearInspector = ({ itemName, equippedGear, compact }) => {
    const t = useT();
    const relicTiers = useGameStore((s) => s.relicTiers);
    const temper = useGameStore((s) => s.weaponTemper?.[itemName] || 0);
    const stats = EQUIPMENT_STATS[itemName];
    const slot = getItemSlot(itemName);

    const card = `p-3 select-none ${compact ? '' : 'text-center'}`;
    if (relicByName(itemName)) {
        // A relic changes a verb rather than adding a stat, so it reads its change in words, at the tier the Forge
        // tempered it to (the tier is the relic's, worn or in the bag). The words are the relic's own share: a talent on
        // the same verb is not in them (ui/relicText.js).
        const tier = relicTier(relicTiers, itemName);
        return (
            <Panel variant="inset" className={card} data-testid="relic-inspect">
                <ItemHead itemName={itemName} kind={`slot.${slot}`} compact={compact} />
                <div className="text-[10px] font-bold text-accent mt-0.5" data-testid="relic-tier">{t('relic.tier', { tier: TIER_NUMERAL[tier] })}</div>
                <div className="text-xs text-text mt-2 border-t-chrome border-ink pt-2" data-testid="relic-effect">{relicEffectText(t, itemName, tier)}</div>
            </Panel>
        );
    }

    if (!stats) {
        return (
            <Panel variant="inset" className={card}>
                <ItemHead itemName={itemName} kind="inspect.item" compact={compact} />
                <div className="text-xs text-text-muted mt-2 border-t-chrome border-ink pt-2" data-testid="item-use">{itemUse(t, itemName)}</div>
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
            <div className="pb-2 border-b-chrome border-ink">
                <ItemHead itemName={itemName} kind={`slot.${slot}`} compact={compact} size={compact ? 36 : 42} />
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

            {activeEquippedName && activeEquippedName !== itemName && (
                <div className="text-[10px] text-text-muted text-center border-t-chrome border-ink pt-1.5 mt-1">
                    {t('inspect.compared', { item: nameOf(t, activeEquippedName) })}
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
        activeSpell: state.activeSpell,
        // A subscription so the combat readout re-derives when the level, and with it the stats, changes.
        level: state.level,
        weaponTemper: state.weaponTemper
    })));

    const t = useT();
    const { short, band } = useHudMode();
    const narrow = band === 'narrow';
    const tight = narrow || short; // no room for the body, nor for the card and the combat numbers at once

    // What the card is about: an item of the bag, or the piece worn in `slot`. A mouse shows what it is over. A finger has
    // no hover, so its first tap shows the card (`tapped`), and the card's button, or a second tap, does what a click does;
    // a tap on nothing puts the card away. It is asked of each press: a laptop with a touch screen has both.
    const finger = React.useRef(false);
    const [picked, setPicked] = React.useState(null);
    const [refused, setRefused] = React.useState(null); // the potion Use would have wasted
    const isHeld = picked && (picked.slot ? gameState.equipment[picked.slot] === picked.item : gameState.inventory.blocks[picked.item] > 0);
    const shown = isHeld ? picked : null;
    const isTapped = (item, slot = null) => shown !== null && shown.tapped && shown.item === item && shown.slot === slot;
    const show = (item, slot = null) => {
        setPicked({ item, slot, tapped: finger.current });
        setRefused((r) => (r === item ? r : null));
    };
    const hover = (item, slot = null) => ({
        onMouseEnter: () => { if (!finger.current) show(item, slot); },
        onMouseLeave: () => { if (!finger.current) setPicked(null); },
    });
    const tappedTile = React.useRef(null);

    // isConsumable / consumeEffect are the PURE exact-name registry (game/consumables.js). Exact match
    // (not substring) so equippable 'Diamond Sword'/'Diamond Helmet'/etc never read as the raw 'Diamond'
    // gem -> no "Use" button, no XP-grant-and-destroy on gear (the consume-trap bug).
    const handleConsume = (e, item) => {
        e.stopPropagation();
        const fx = consumeEffect(item);
        if (!fx) return; // not a consumable (e.g. equippable gear) -> never consume/destroy it
        const s = useGameStore.getState();
        // A potion whose every effect the cap would clamp away is refused, not spent for nothing. The panel says so
        // itself: the HUD's toasts are not drawn while a panel is up.
        if (!fx.xp && (!fx.heal || s.playerHealth >= s.maxHealth) && (!fx.mana || s.mana >= s.maxMana)) {
            setRefused(item);
            return;
        }
        setRefused(null);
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
    const spellDmg = castNumbers(useGameStore.getState(), gameState.activeSpell).damage;

    const slotsUsed = Object.values(gameState.inventory.blocks).filter(v => v > 0).length;

    // What the card's button does for a finger: a worn piece comes off; for the bag it presses the tile, so what an item
    // does is written once, on its tile.
    const action = !shown?.tapped ? null
        : shown.slot ? 'ui.unequip'
        : getItemSlot(shown.item) !== null ? 'ui.equip'
        : isConsumable(shown.item) ? 'ui.use'
        : idForBlock(shown.item) === null ? null : 'ui.buildWith';
    const act = () => (shown.slot ? handleUnequip(shown.slot) : tappedTile.current?.click());

    return (
        <Modal testId="inventory-modal" label={t('ui.inventory')} className="absolute inset-0 bg-ink/75 under-tabs grid place-items-center z-50 select-none animate-fade-in" onClose={onClose}>
            <Panel
                variant="raise"
                shadow="shadow-elev-xl"
                className={`w-[884px] max-w-[95vw] max-h-full flex flex-col overflow-hidden p-0 ${narrow ? 'h-full' : ''}`}
                onClick={e => e.stopPropagation()}
            >
                {/* Header bar */}
                <div className={`flex-none flex items-center justify-between px-5 bar-top bg-panel-raise border-b-chrome border-ink ${tight ? 'py-2' : 'py-4'}`}>
                    <div className="flex items-baseline gap-3">
                        <span className="font-display text-xxl tracking-wide">{t('ui.inventory')}</span>
                        <span className="text-xs font-bold tracking-[2px] uppercase text-accent">{!narrow && `${t('ui.backpack')} · `}{t('ui.level_short')} {playerLevel}</span>
                    </div>
                    <Button variant="ghost" size="icon" text="text-text-muted" aria-label={t('ui.close')} onClick={onClose} className="w-9 h-9">
                        <Icon name="close" size={18} />
                    </Button>
                </div>

                {/* Three columns: what is worn, the card and the combat numbers, the bag. On a phone held upright they stack:
                    the worn pieces in a row, the bag scrolling under them, and the card at the bottom, by the thumb. */}
                <div className={narrow ? 'min-h-0 flex-1 flex flex-col gap-3 px-4 pt-3 pb-4' : `min-h-0 grid grid-cols-3 gap-4 h-[440px] ${short ? 'px-4 py-3' : 'p-5'}`}
                    onPointerOverCapture={(e) => { finger.current = e.pointerType !== 'mouse'; }}
                    onClick={() => { if (finger.current) setPicked(null); }}>
                    {/* ── What is worn ── */}
                    <div className={narrow ? 'flex-none' : 'flex flex-col gap-3 overflow-y-auto'}>
                        {!tight && (
                            <Panel variant="inset" className="relative h-[160px] grid place-items-center overflow-hidden flex-none">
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
                        )}
                        {!narrow && <h3 className="font-display text-xs font-bold text-text-muted uppercase tracking-[2px] text-center">{t('panel.gearSlots')}</h3>}
                        <div className={narrow ? 'grid grid-cols-6 gap-2' : 'grid grid-cols-[repeat(3,3.5rem)] gap-2 justify-center'}>
                            {WORN.map(({ slot, icon, at }) => {
                                const item = gameState.equipment[slot];
                                return (
                                    <div key={slot} data-testid={`${slot}-slot`} className={tight ? undefined : at}>
                                        <WornSlot slot={slot} icon={icon} item={item} size={narrow ? 'w-full aspect-square' : 'w-14 h-14'}
                                            tapped={isTapped(item, slot)} hover={hover(item, slot)}
                                            onPress={(e) => {
                                                e.stopPropagation();
                                                if (finger.current && !isTapped(item, slot)) show(item, slot);
                                                else handleUnequip(slot);
                                            }} />
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* ── The card and the combat numbers; where the room is tight, the card in their place ── */}
                    <div className={narrow ? 'order-last flex-none h-[232px] flex flex-col gap-2' : 'flex flex-col gap-3 overflow-hidden'} data-testid="inventory-card" onClick={(e) => e.stopPropagation()}>
                        {(shown || !tight) && (
                            <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">
                                <div className="my-auto flex flex-col gap-2">
                                    {shown ? (
                                        <GearInspector itemName={shown.item} equippedGear={gameState.equipment} compact={tight} />
                                    ) : (
                                        <Panel variant="inset" className="text-center p-4">
                                            <div className="grid place-items-center mb-2 text-text-muted opacity-40"><Icon name="upgrade" size={32} /></div>
                                            <div className="text-xs text-text-muted font-semibold">{t('panel.gearHint')}</div>
                                        </Panel>
                                    )}
                                    {refused && <Toast status="warn" display="flex" className="text-sm" data-testid="inventory-refused">{t('deny.alreadyFull')}</Toast>}
                                </div>
                            </div>
                        )}
                        {action && <Button className="flex-none w-full min-h-11" data-testid="inventory-act" onClick={act}>{t(action)}</Button>}
                        {(!tight || !shown) && (
                            <Panel variant="base" className="px-4 py-3 flex-none">
                                <h4 className="font-display text-[10px] font-bold text-accent uppercase tracking-[2px] mb-2">{t('panel.combatStats')}</h4>
                                <div className="space-y-1.5 text-xs">
                                    <div className="flex items-center gap-2"><Icon name="sword" size={16} className="text-stat-atk flex-none" /><span className="flex-1 text-text-muted">{t('stat.physicalHit')}</span><span className="font-bold tabular-nums">{t('stat.dmg', { n: meleeDmg })}</span></div>
                                    <div className="flex items-center gap-2"><Icon name="force" size={16} className="text-stat-crit flex-none" /><span className="flex-1 text-text-muted">{t('stat.critStrike')}</span><span className="font-bold tabular-nums">{critChance}%</span></div>
                                    <div className="flex items-center gap-2"><Icon name="shield" size={16} className="text-stat-def flex-none" /><span className="flex-1 text-text-muted">{t('stat.mitigation')}</span><span className="font-bold tabular-nums">-{armorMitigation}%</span></div>
                                    <div className="flex items-center gap-2" data-testid="stat-spell"><Icon name="magic" size={16} className="text-spell-arcane flex-none" /><span className="flex-1 text-text-muted">{t(spellLabelKey(gameState.activeSpell))}</span><span className="font-bold tabular-nums">{t('stat.dmg', { n: spellDmg })}</span></div>
                                </div>
                            </Panel>
                        )}
                        {tight && !shown && <p className="mt-auto text-xs text-text-muted text-center">{t('panel.gearHint')}</p>}
                    </div>

                    {/* ── The bag ── */}
                    <div className={`flex flex-col overflow-hidden ${narrow ? 'flex-1 min-h-0' : ''}`}>
                        <div className="font-display text-sm font-bold tracking-[2px] uppercase text-text-muted mb-2.5 flex items-baseline justify-between">
                            <span>{t('ui.items')}</span>
                            <span className="tabular-nums text-accent text-xs">{t('panel.slotsUsed', { n: slotsUsed })}</span>
                        </div>

                        <div className={`flex-1 overflow-y-auto grid gap-2 pr-1 content-start ${narrow ? 'grid-cols-5' : 'grid-cols-4'}`}>
                            {Object.entries(gameState.inventory.blocks).map(([type, count]) => {
                                if (count <= 0) return null;
                                const isEquip = getItemSlot(type) !== null;
                                const rarity = getItemRarity(type);

                                return (
                                    <div
                                        key={type}
                                        ref={isTapped(type) ? tappedTile : null}
                                        {...hover(type)}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (finger.current && !isTapped(type)) { show(type); return; }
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
                                            } else show(type);
                                        }}
                                        className="relative group cursor-pointer"
                                        data-item={type}
                                        title={nameOf(t, type)}
                                    >
                                        <Slot rarity={rarity} selected={isTapped(type)} className="w-full">
                                            <ItemIcon itemName={type} size={34} />
                                            {/* Quantity badge */}
                                            {count > 1 && (
                                                <span className="absolute bottom-1 right-1.5 text-[12px] font-bold text-text tabular-nums" style={{ textShadow: '0 1px 2px #000' }}>
                                                    {count}
                                                </span>
                                            )}
                                        </Slot>

                                        {isConsumable(type) && (
                                            <div className="absolute top-0.5 right-0.5 z-10 [@media(hover:none)]:hidden">
                                                <Button
                                                    variant="primary"
                                                    size={null}
                                                    onClick={(e) => { if (!finger.current) handleConsume(e, type); }}
                                                    className="gap-2 text-[8px] px-1.5 py-0.5 leading-none"
                                                >
                                                    {t('ui.use')}
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Footer Tip */}
                <div className="flex-none text-[10px] text-text-muted uppercase tracking-widest text-center bar-bottom border-t-chrome border-ink px-5 py-2 bg-panel-inset empty:hidden">
                    {t('panel.footer.gear')}
                </div>
            </Panel>
        </Modal>
    );
};


// Each spell's ring and glyph; its colour is the ring's --ui-spell-<ring>.
const SPELL_LOOK = {
    fireball: { ring: 'fire', icon: 'fire' }, iceball: { ring: 'ice', icon: 'ice' },
    lightning: { ring: 'lightning', icon: 'lightning' }, arcane: { ring: 'arcane', icon: 'magic' },
};

export const MagicSystem = ({ onClose }) => {
    const t = useT();
    // Read for the redraw: a level or a new hat changes every number below.
    useGameStore(useShallow((s) => [s.level, s.equipment]));
    const state = useGameStore.getState();

    return (
        <Modal testId="magic-panel" className="absolute inset-0 bg-ink/75 under-tabs grid place-items-center z-50 select-none animate-fade-in" label={t('panel.magicSpells')} onClose={onClose}>
            <Panel
                variant="raise"
                shadow="shadow-elev-xl"
                className="w-[440px] max-w-[95vw] max-h-full flex flex-col overflow-hidden p-0"
                onClick={e => e.stopPropagation()}
            >
                {/* Header bar */}
                <div className="flex-none flex items-center justify-between px-5 py-4 bar-top bg-panel-raise border-b-chrome border-ink">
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
                    {SPELL_ORDER.map((id, i) => {
                        const { ring, icon } = SPELL_LOOK[id];
                        const { damage, mana } = castNumbers(state, id);
                        return (
                            <Panel key={id} variant="inset" text={`text-spell-${ring}`} className="flex items-center gap-4 p-3" data-testid={`spell-row-${id}`}>
                                <SpellRing spell={ring} keyLabel={String(i + 1)} size={52} className="flex-none">
                                    <Icon name={icon} size={28} />
                                </SpellRing>
                                <div className="flex-1 min-w-0">
                                    <div className="font-display font-bold tracking-wide text-text">{t(spellLabelKey(id))}</div>
                                    <div className="text-xs text-text-muted leading-tight">{t(`spellDesc.${ring}`)}</div>
                                    <div className="flex gap-4 text-xs mt-1.5">
                                        <span className="flex items-center gap-1 text-stat-atk font-bold tabular-nums">
                                            <Icon name="sword" size={13} className="flex-none" />{t('stat.dmg', { n: damage })}
                                        </span>
                                        <span className="flex items-center gap-1 text-spell-ice font-bold tabular-nums">
                                            <Icon name="mana" size={13} className="flex-none" />{t('stat.mp', { n: mana })}
                                        </span>
                                    </div>
                                </div>
                            </Panel>
                        );
                    })}
                </div>

                {/* Footer Tip */}
                <div className="flex-none text-[10px] text-text-muted uppercase tracking-widest text-center bar-bottom border-t-chrome border-ink px-5 py-2 bg-panel-inset empty:hidden">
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
    // ToolIcon = lucide chrome glyph per build mode (app-chrome, not game-icon content).
    const tools = [
        { id: 'single', ToolIcon: Square },
        { id: 'wall', ToolIcon: Layers },
        { id: 'floor', ToolIcon: Grid3x3 },
        { id: 'cube', ToolIcon: Box },
        { id: 'delete', ToolIcon: Trash2 },
    ];

    return (
        <Modal testId="building-panel" className="absolute inset-0 bg-ink/75 grid place-items-center z-50 select-none animate-fade-in" label={t('panel.buildingTools')} onClose={onClose}>
            <Panel
                variant="raise"
                shadow="shadow-elev-xl"
                className="w-[480px] max-w-[95vw] max-h-[90vh] flex flex-col overflow-hidden p-0"
                onClick={e => e.stopPropagation()}
            >
                {/* Header bar */}
                <div className="flex-none flex items-center justify-between px-5 py-4 bar-top bg-panel-raise border-b-chrome border-ink">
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
                    <Panel variant="inset" className="p-3">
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
                                            <div className="font-display font-bold text-sm text-text leading-tight">{t(`tool.${tool.id}`)}</div>
                                            <div className="text-[11px] text-text-muted leading-tight">{t(`tool.${tool.id}.desc`, { n: sizeOf(tool.id) })}</div>
                                        </div>
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    {/* Selected Block Preview */}
                    <Panel variant="inset" className="p-3 flex items-center gap-3">
                        <div
                            className="w-10 h-10 rounded-sm border-chrome border-ink flex-none"
                            style={{ backgroundColor: BLOCK_TYPES[gameState.selectedBlock]?.color || '#567C35' }}
                        />
                        <div>
                            <div className="font-display text-[10px] font-bold text-accent uppercase tracking-[2px]">{t('panel.selectedBlock')}</div>
                            <div className="font-bold text-text">{nameOf(t, gameState.selectedBlock)}</div>
                        </div>
                    </Panel>
                </div>

                {/* Footer Tip */}
                <div className="flex-none text-[10px] text-text-muted uppercase tracking-widest text-center bar-bottom border-t-chrome border-ink px-5 py-2 bg-panel-inset empty:hidden">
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
        reducedMotion: state.reducedMotion, setReducedMotion: state.setReducedMotion,
        frameCap: state.frameCap, setFrameCap: state.setFrameCap,
        sfxVolume: state.sfxVolume, setSfxVolume: state.setSfxVolume,
        musicVolume: state.musicVolume, setMusicVolume: state.setMusicVolume,
        masterMuted: state.masterMuted, setMasterMuted: state.setMasterMuted,
    })));
    const t = useT();
    return (
        <Modal testId="settings-panel" className="absolute inset-0 bg-ink/75 grid place-items-center z-50 select-none animate-fade-in" label={t('ui.settings')} onClose={onClose}>
            <Panel
                variant="raise"
                shadow="shadow-elev-xl"
                className="w-[380px] max-w-[95vw] max-h-[90vh] flex flex-col overflow-hidden p-0"
                onClick={e => e.stopPropagation()}
            >
                {/* Header bar */}
                <div className="flex-none flex items-center justify-between px-5 py-4 bar-top bg-panel-raise border-b-chrome border-ink">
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
                    <Panel variant="inset" className="flex items-center justify-between px-3 py-2.5">
                        <span className="font-bold text-text">{t('panel.showStats')}</span>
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
                    <Panel variant="inset" className="p-3">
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
                    <Panel variant="inset" className="p-3">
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

                    {/* ON: no shake and no hitstop, whatever the dial says. OFF: the dial's own strength again. It starts
                        as the device's own preference (App), and a press here is the player's say over it. */}
                    <Panel variant="inset" className="flex items-center justify-between px-3 py-2.5">
                        <span className="font-bold text-text">{t('panel.reducedMotion')}</span>
                        <Button
                            variant={gameState.reducedMotion ? 'primary' : 'secondary'}
                            size="sm"
                            onClick={() => gameState.setReducedMotion(!gameState.reducedMotion)}
                            className="min-w-[64px]"
                            aria-pressed={gameState.reducedMotion}
                            data-testid="reduced-motion-toggle"
                        >
                            {gameState.reducedMotion ? t('ui.on') : t('ui.off')}
                        </Button>
                    </Panel>

                    {/* Frame Rate (perf plan 2026-09-23, Task 4): 60 by default — an uncapped loop on a 120 Hz laptop does
                        twice the GPU work for little a player sees. Unlimited follows the display. */}
                    <Panel variant="inset" className="flex items-center justify-between px-3 py-2.5">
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
                    <Panel variant="inset" className="flex items-center justify-between px-3 py-2.5">
                        <span className="font-bold text-text">{t('panel.language')}</span>
                        <LocaleToggle className="min-w-[96px]" />
                    </Panel>

                    {/* SFX Volume (M3 #3: drives the WebAudio master-bus gain; 0% = silent SFX). Music
                        volume + master mute are the sibling panels below (both shipped). */}
                    <Panel variant="inset" className="p-3">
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
                    <Panel variant="inset" className="p-3">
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
                    <Panel variant="inset" className="flex items-center justify-between px-3 py-2.5">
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
                        <Icon name="compass" size={18} className="flex-none" /> {t('panel.howToPlay')}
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
                            <MapIcon width={18} height={18} strokeWidth={2.5} aria-hidden /> {t('panel.manageWorlds')}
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
                        {t('panel.resume')}
                    </Button>
                </div>

                {/* Footer Tip */}
                <div className="flex-none text-[10px] text-text-muted uppercase tracking-widest text-center bar-bottom border-t-chrome border-ink px-5 py-2 bg-panel-inset empty:hidden">
                    {t('panel.footer.settings')}
                </div>
            </Panel>
        </Modal>
    );
});
