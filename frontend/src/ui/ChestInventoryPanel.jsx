// Extracted from AdvancedGameFeatures S3-M4 (the AGF dissolve, part 1): verbatim, same behavior.
import React from 'react';
import { m } from 'framer-motion';
import { useGameStore } from '../store/useGameStore';
import { useT } from '../i18n/i18n.js';
import { itemName } from '../i18n/names.js';
import { ItemIcon } from './panels/itemUi';
import { Panel, Button, Icon, Slot } from './primitives/index.js';
import { useSurfaceProps } from './primitives/Modal.jsx';
import './panels/panelStrings.js';

export const ChestInventoryPanel = React.memo(({ coords, onClose }) => {
    const t = useT();
    const playerInventory = useGameStore(state => state.inventory?.blocks || {});
    const chestsMap = useGameStore(state => state.chests || new Map());
    const transferItem = useGameStore(state => state.transferItem);
    // While the panel fades out it claims no touch and takes no pointer (ui/primitives/Modal.jsx useSurfaceProps).
    const surface = useSurfaceProps();
    // Where the press began: the click that opened the panel, or a drag out of the card, ends on the backdrop too
    // (ui/primitives/Modal.jsx's rule), and neither is a press on it.
    const downOnBackdrop = React.useRef(false);

    // KEYBOARD OPERABILITY FOR THE TRANSFER TILES. Both grids drive their transfer from onClick on a
    // <Slot>, which renders a plain div — so the only way to move an item between backpack and chest was a
    // pointer. Slot spreads ...props onto that div, so role/tabIndex/onKeyDown need no primitive change.
    const keyActivate = (fn) => (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();   // Space would scroll the grid
      fn();
    };

    const chestData = chestsMap.get(coords) || { inventory: {}, name: 'Wooden Chest' };
    const chestInventory = chestData.inventory || {};

    const availableItems = Object.entries(playerInventory).filter(([_, qty]) => qty > 0);
    const chestItems = Object.entries(chestInventory).filter(([_, qty]) => qty > 0);

    return (
        <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            {...surface}
            aria-label={t('chest.title')}
            tabIndex={-1}
            className="absolute inset-0 z-50 overflow-y-auto bg-ink/75"
        >
            {/* The outer element scrolls and this wrapper centres: centring on the scroll
                element itself put the stacked card's top, and its only close, above a landscape phone's screen, where
                no scroll reaches. The wrapper is the backdrop: a press that begins and ends on it closes the panel,
                the one close a touch player has besides the X (Esc is the keyboard's; the tray sits under the scrim). */}
            <div className="flex min-h-full items-center justify-center p-4" data-testid="chest-backdrop"
                onPointerDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget; }}
                onClick={(e) => {
                    const began = downOnBackdrop.current;
                    downOnBackdrop.current = false;
                    if (began && e.target === e.currentTarget) onClose?.();
                }}>
            <m.div
                initial={{ scale: 0.9, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.9, y: 20 }}
                className="max-w-3xl w-full"
            >
                <Panel variant="raise" className="p-6 flex flex-col">
                    {/* Header */}
                    <div className="flex items-center justify-between mb-6 pb-4 border-b-chrome border-ink">
                        <h2 className="font-display text-2xl uppercase tracking-wide text-accent flex items-center gap-2">
                            <Icon name="chest-open" size={24} className="flex-none" /> {t('chest.title')}
                        </h2>
                        <Button variant="ghost" size="icon" text="text-text-muted" aria-label={t('ui.close')} onClick={onClose} className="w-10 h-10" data-testid="chest-close">
                            <Icon name="close" size={18} />
                        </Button>
                    </div>

                    {/* Double Columns grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Player inventory panel */}
                        <Panel variant="inset" className="p-4 flex flex-col gap-3">
                            <h3 className="flex items-center gap-2 font-display text-sm text-text uppercase tracking-widest border-b-chrome border-ink pb-2"><Icon name="backpack" size={16} className="flex-none" /> {t('chest.backpackTitle')}</h3>
                            {availableItems.length === 0 ? (
                                <div className="py-8 text-center text-xs text-text-muted">{t('chest.backpackEmpty')}</div>
                            ) : (
                                <div className="grid grid-cols-4 auto-rows-max gap-2 max-h-60 overflow-y-auto pr-1">
                                    {availableItems.map(([item, qty]) => (
                                        <Slot
                                            key={item}
                                            onClick={() => transferItem(coords, item, 1, 'to_chest')}
                                            onKeyDown={keyActivate(() => transferItem(coords, item, 1, 'to_chest'))}
                                            role="button"
                                            tabIndex={0}
                                            aria-label={t('chest.moveIn', { item: itemName(t, item), n: qty })}
                                            display="flex"
                                            className="!aspect-auto p-2 cursor-pointer active:translate-x-[2px] active:translate-y-[2px] transition-transform duration-150 flex-col justify-between min-h-[88px]"
                                        >
                                            <ItemIcon itemName={item} size={28} />
                                            <div className="text-text text-xs font-bold leading-tight text-center break-words max-w-full mt-1 mb-auto">{itemName(t, item)}</div>
                                            <div className="px-2 py-0.5 rounded-sm bg-track text-[10px] text-text-muted font-bold mt-1 tabular-nums">x{qty}</div>
                                        </Slot>
                                    ))}
                                </div>
                            )}
                            <p className="text-[10px] text-text-muted text-center mt-2">{t('chest.toChest')}</p>
                        </Panel>

                        {/* Chest inventory panel */}
                        <Panel variant="inset" className="p-4 flex flex-col gap-3">
                            <h3 className="flex items-center gap-2 font-display text-sm text-accent uppercase tracking-widest border-b-chrome border-ink pb-2"><Icon name="chest-open" size={16} className="flex-none" /> {t('chest.vaultTitle')}</h3>
                            {chestItems.length === 0 ? (
                                <div className="py-8 text-center text-xs text-text-muted">{t('chest.vaultEmpty')}</div>
                            ) : (
                                <div className="grid grid-cols-4 auto-rows-max gap-2 max-h-60 overflow-y-auto pr-1">
                                    {chestItems.map(([item, qty]) => (
                                        <Slot
                                            key={item}
                                            onClick={() => transferItem(coords, item, 1, 'from_chest')}
                                            onKeyDown={keyActivate(() => transferItem(coords, item, 1, 'from_chest'))}
                                            role="button"
                                            tabIndex={0}
                                            aria-label={t('chest.moveOut', { item: itemName(t, item), n: qty })}
                                            display="flex"
                                            className="!aspect-auto p-2 cursor-pointer active:translate-x-[2px] active:translate-y-[2px] transition-transform duration-150 flex-col justify-between min-h-[88px]"
                                        >
                                            <ItemIcon itemName={item} size={28} />
                                            <div className="text-accent text-xs font-bold leading-tight text-center break-words max-w-full mt-1 mb-auto">{itemName(t, item)}</div>
                                            <div className="px-2 py-0.5 rounded-sm bg-track text-[10px] text-text-muted font-bold mt-1 tabular-nums">x{qty}</div>
                                        </Slot>
                                    ))}
                                </div>
                            )}
                            <p className="text-[10px] text-text-muted text-center mt-2">{t('chest.toBackpack')}</p>
                        </Panel>
                    </div>
                </Panel>
            </m.div>
            </div>
        </m.div>
    );
});
