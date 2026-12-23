import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.ts';
import { BlockIcon, Icon, Slider, Slot } from '../primitives/index.ts';
import type { IconName } from '../primitives/Icon.tsx';
import { HOTBAR_BLOCKS } from '../../world/Blocks.js';
import { MAX_SIZE } from '../../game/buildFootprint.js';
import { MenuPage, Heading } from './MenuPage.jsx';
import { itemName, type BlockKey } from './names.ts';

type Shape = keyof typeof MAX_SIZE;
const SLIDER_MAX = 10;
const TOOLS = [['single', 'single'], ['wall', 'wall'], ['floor', 'floor'], ['cube', 'cube'], ['delete', 'trash']] as const satisfies readonly (readonly [Shape, IconName])[];

/** What to build with, and how much of it at a stroke. The store holds both, so the page opens on what was picked last. */
export const BuildingTools = React.memo(({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const { mode, size, block, blocks, setMode, setSize, pickBlock } = useGameStore(useShallow((s) => ({
    mode: s.buildingMode as Shape, size: s.buildSize, block: s.selectedBlock, blocks: s.inventory.blocks, setMode: s.setBuildingMode, setSize: s.setBuildSize, pickBlock: s.setSelectedBlock,
  })));
  // Each tool says the size it builds at, and the slider ends at the picked tool's largest: a footprint is capped at
  // MAX_CELLS (game/buildFootprint.js). The store keeps the size the player slid to, for the tools that reach it.
  const sizeOf = (id: Shape) => Math.max(1, Math.min(size, MAX_SIZE[id] ?? 1, SLIDER_MAX));
  const max = Math.min(SLIDER_MAX, MAX_SIZE[mode] ?? 1);
  return (
    <MenuPage testId="building-panel" label={t('panel.buildingTools')} onClose={onClose}>
      <div className="menu-cols build">
        <div className="menu-col">
          <Heading>{t('build.shape')}</Heading>
          <div className="menu-scroll menu-col" style={{ gap: 8 }}>
            {TOOLS.map(([id, icon]) => (
              <button key={id} type="button" aria-pressed={mode === id} data-tool={id} onClick={() => setMode(id)} className="cut lit-row flex items-center gap-4 px-4 py-2.5">
                <Icon name={icon} size={34} className={mode === id ? 'text-accent-raise' : 'text-text-muted'} />
                <span className="min-w-0"><b className="block font-display text-lg leading-tight">{t(`build.${id}`)}</b><small className="text-sm text-text-muted">{t(`build.${id}.what`, { n: sizeOf(id) })}</small></span>
              </button>
            ))}
          </div>
          {max > 1 && (
            <div className="set-row" style={{ border: 0 }}>
              <b>{t('panel.buildSize')}</b>
              <div className="set-ctl">
                <Slider min="1" max={String(max)} value={sizeOf(mode)} onChange={(e) => setSize(parseInt(e.target.value))} aria-label={t('a11y.buildSize')} />
                <output data-testid="build-size">{sizeOf(mode)}</output>
              </div>
            </div>
          )}
        </div>
        <div className="menu-col">
          <Heading note={itemName(t, block)}>{t('build.with')}</Heading>
          <div className="menu-scroll build-blocks">
            {(HOTBAR_BLOCKS as BlockKey[]).map((type) => (
              <button key={type} type="button" className="bag-item" aria-pressed={block === type} aria-label={itemName(t, type)} data-block-choice={type} onClick={() => pickBlock(type)}>
                <Slot selected={block === type} className={blocks[type] > 0 ? '' : 'opacity-50'}><BlockIcon type={type} size={52} /></Slot>
                <span className="build-name">{itemName(t, type)}<b>{blocks[type] ?? 0}</b></span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </MenuPage>
  );
});
