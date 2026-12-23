// GiantForge.jsx — Mara's third line: two of the same crate weapon into its giant, and a spare into a giant already made
// (game/crates.js forgeable). Using up the one in the player's hand is asked first.
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../../store/useGameStore';
import { Panel, Button } from '../primitives/index.js';
import { ItemIcon } from '../panels/itemUi';
import { useT } from '../../i18n/i18n.js';
import { itemName } from '../../i18n/names.ts';
import { forgeable } from '../../game/crates.js';
import { TEMPER_MAX, weaponByName } from '../../game/weapons.js';
import { RarityMark } from './weaponText.jsx';

export function GiantForge({ onForged }) {
  const t = useT();
  const state = useGameStore(useShallow((s) => ({ inventory: s.inventory, equipment: s.equipment, weaponTemper: s.weaponTemper, forgeGiant: s.forgeGiant })));
  const [asking, setAsking] = useState(null);
  const offers = forgeable(state);
  const forge = (o) => {
    if (o.usesHeld && asking !== o.name) { setAsking(o.name); return; }
    setAsking(null);
    const made = state.forgeGiant(o.name);
    if (made) onForged(made.giant);
  };
  if (!offers.length) return <Panel variant="inset" text="text-text-muted" className="p-3 text-sm" data-testid="forge-giant-none">{t('forge.giantNone')}</Panel>;
  return offers.map((o) => (
    <Panel key={o.name} variant="inset" className="p-3" data-testid={`forge-giant-${o.name}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <ItemIcon itemName={o.giant} size={34} />
          <div className="min-w-0">
            <RarityMark rarity={weaponByName(o.name).rarity} className="text-xs" />
            <div className="text-sm font-display text-text">{t(o.kind === 'giant' ? 'forge.giantMake' : 'forge.giantTemper', { name: itemName(t, o.name), giant: itemName(t, o.giant), n: o.temper, max: TEMPER_MAX })}</div>
            {o.kind === 'giant' && <div className="text-xs text-text-muted">{t(weaponByName(o.name).rarity === 'mythic' ? 'forge.giantGainMythic' : 'forge.giantGain')}</div>}
          </div>
        </div>
        {asking !== o.name && <Button size="sm" onClick={() => forge(o)} data-testid={`forge-giant-buy-${o.name}`}>{t('forge.forgeIt')}</Button>}
      </div>
      {asking === o.name && (
        <div className="flex flex-wrap items-center justify-end gap-2 mt-3" data-testid="forge-giant-ask">
          <span className="text-sm text-text mr-auto">{t('forge.giantHeld', { name: itemName(t, o.name) })}</span>
          <Button variant="secondary" size="sm" onClick={() => setAsking(null)}>{t('forge.no')}</Button>
          <Button size="sm" onClick={() => forge(o)} data-testid="forge-giant-yes">{t('forge.yes')}</Button>
        </div>
      )}
    </Panel>
  ));
}
