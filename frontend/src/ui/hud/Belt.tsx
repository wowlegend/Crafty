// The belt: nine blocks, the spell in hand beside them, and the level as a thread of fire along the top. On a thumb screen the
// spell in hand is the Cast button's own face (ui/TouchControlsSurface.jsx).
//
// The slots are buttons inside `data-hud-interactive`: the touch router leaves any tap that starts there to the slot
// (input/touchOwnership.js), or a tablet player could never change block.
import React, { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { xpForLevel } from '../../game/progression.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.ts';
import { Slot, Icon, BlockIcon, SpellRing } from '../primitives/index.ts';
import { BLOCK_TYPES, HOTBAR_BLOCKS } from '../../world/Blocks.js';
import { itemName, type BlockKey } from '../menu/names.ts';
import type { HudState } from '../../store/hudState.ts';
import { spellGlyph } from '../../input/spellPicker.js';
import { useHudMode } from '../hudLayout.ts';
import { onTap } from '../../input/touchTap.ts';

/** The block's name, for a moment after the hand changes. */
function BlockName({ type }: { type: string }) {
  const t = useT();
  const first = useRef<string | null>(type);
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    if (first.current === type) return;
    first.current = null;
    setName(type);
  }, [type]);
  if (!name) return null;
  return <div key={name} className="belt-name halo">{itemName(t, name)}</div>;
}

function SpellInHand() {
  const spell = useGameStore((s) => s.activeSpell);
  const g = spellGlyph(spell);
  return <SpellRing spell={g} active size={54} data-testid="spell-in-hand" data-spell={spell}><Icon name={g} size={32} /></SpellRing>;
}

/** The level, and how far to the next one. */
function Level() {
  const t = useT();
  const { level, currentXP } = useGameStore(useShallow((s) => ({ level: s.level, currentXP: s.currentXP })));
  return (
    <div data-testid="hotbar-xp-row" className="belt-xp">
      <span data-testid="hotbar-level" className="belt-level num halo" >{t('hud.level', { level })}</span>
      <span className="belt-thread"><i data-testid="hotbar-xp" style={{ width: `${Math.max(0, Math.min(100, (currentXP / xpForLevel(level)) * 100 || 0))}%` }} /></span>
    </div>
  );
}

export const Belt = React.memo(({ gameState }: { gameState: Pick<HudState, 'selectedBlock' | 'inventory' | 'setSelectedBlock'> }) => {
  const t = useT();
  const keys = useHudMode() === 'keys';
  if (!gameState) return null;
  const held = gameState.selectedBlock;
  return (
    <div data-hud-interactive data-testid="hotbar" className="belt">
      <BlockName type={held} />
      <Level />
      <div className="belt-slots">
        {(HOTBAR_BLOCKS as BlockKey[]).map((type) => {
          if (!BLOCK_TYPES[type]) return null;
          const n = gameState.inventory?.blocks?.[type] || 0;
          return (
            <Slot key={type} selected={held === type} className="belt-slot" data-hotbar-block={type} data-empty={n <= 0}
              title={`${itemName(t, type)} (${n})`} {...onTap(() => gameState.setSelectedBlock(type))}>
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
