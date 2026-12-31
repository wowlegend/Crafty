// The belt: nine blocks, the spell in hand beside them, and the level as a thread of fire along the top. On a thumb screen the spell in hand is on the
// button that throws it. `data-hud-interactive`: the touch layer leaves a tap that starts there to the slot (input/touchOwnership.ts).
import React, { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { xpForLevel } from '../../game/progression.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.ts';
import { Slot, Icon, BlockIcon, Key } from '../primitives/index.ts';
import { usePad } from '../../input/pad.ts';
import { BLOCK_TYPES, HOTBAR_BLOCKS } from '../../world/Blocks.js';
import { itemName, type BlockKey } from '../menu/names.ts';
import { spellGlyph } from '../../input/spellPicker.js';
import { useHudMode } from '../hudLayout.ts';
import { onTap } from '../../input/touchTap.ts';

/** The block's name, for a moment after the hand changes; and with keys or a pad, which button places it and which puts it back. */
function BlockName({ type, building, keys }: { type: string; building: boolean; keys: boolean }) {
  const t = useT(), pad = usePad();
  const held = building || !keys ? type : null, first = useRef<string | null>(held);
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    if (first.current === held) return;
    first.current = null;
    setName(held);
  }, [held]);
  if (!name) return null;
  return (
    <div key={name} className="belt-name halo" data-testid="belt-name">
      {itemName(t, name)}
      {keys && <small><Key>{'RMB'}</Key>{t('belt.place')}{!pad && <><Key>{'C'}</Key>{t('belt.stow')}</>}</small>}
    </div>
  );
}

function SpellInHand() {
  const spell = useGameStore((s) => s.activeSpell);
  const g = spellGlyph(spell);
  return (
    <div className="spell-ring relative grid place-items-center rounded-full spell-ring-lit" style={{ width: 54, height: 54, '--spell': `var(--ui-spell-${g})` }} data-testid="spell-in-hand" data-spell={spell}>
      <Icon name={g} size={32} />
    </div>
  );
}

/** What a press will build where it is more than one block, or that it takes back what was built: picked on the Build page and out of sight there. */
const SHAPES = { wall: 'wall', floor: 'floor', cube: 'cube', delete: 'trash' } as const;

/** The level, and how far to the next one; and the shape that is being built with. */
function Level() {
  const t = useT(), shape = useGameStore((s) => s.buildingMode);
  const { level, currentXP } = useGameStore(useShallow((s) => ({ level: s.level, currentXP: s.currentXP })));
  return (
    <div data-testid="hotbar-xp-row" className="belt-xp">
      <span data-testid="hotbar-level" className="belt-level num halo" >{t('hud.level', { level })}</span>
      <span className="belt-thread"><i data-testid="hotbar-xp" style={{ width: `${Math.max(0, Math.min(100, (currentXP / xpForLevel(level)) * 100 || 0))}%` }} /></span>
      {shape !== 'single' && <span data-testid="belt-shape" className="belt-level belt-shape halo"><Icon name={SHAPES[shape]} size={18} />{t(`build.${shape}`)}</span>}
    </div>
  );
}

export const Belt = React.memo(() => {
  const t = useT();
  const keys = useHudMode() === 'keys';
  const held = useGameStore((s) => s.selectedBlock), building = useGameStore((s) => s.building > 0), blocks = useGameStore((s) => s.inventory?.blocks);
  // One chosen in the bag that has no place here (snow, leaves) has the last one while it is chosen.
  const row = !BLOCK_TYPES[held] || HOTBAR_BLOCKS.includes(held) ? HOTBAR_BLOCKS : [...HOTBAR_BLOCKS.slice(0, -1), held];
  return (
    <div data-hud-interactive data-testid="hotbar" className="belt" data-stowed={(keys && !building) || undefined}>
      <BlockName type={held} building={building} keys={keys} />
      <Level />
      <div className="belt-slots">
        {(row as BlockKey[]).map((type) => {
          if (!BLOCK_TYPES[type]) return null;
          const n = blocks?.[type] || 0;
          return (
            <Slot key={type} selected={(building || !keys) && held === type} className="belt-slot" data-hotbar-block={type} data-empty={n <= 0}
              title={`${itemName(t, type)} (${n})`} {...onTap(() => useGameStore.getState().setSelectedBlock(type))}>
              <BlockIcon type={type} size={32} />
              <span data-hotbar-count className={`belt-n num halo ${n > 0 ? '' : 'text-text-muted'}`}>{n > 999 ? '999+' : n}</span>
            </Slot>
          );
        })}
      </div>
      {keys && <div className="belt-spell"><SpellInHand /></div>}
    </div>
  );
});
