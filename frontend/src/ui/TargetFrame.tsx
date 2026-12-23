import React from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import { useT } from '../i18n/i18n.ts';
import { entityName } from '../game/creatureName.ts';
import { SNARE_HP_FRAC } from '../game/soulbind.ts';

/** The one you are aiming at: its name, and its health as a line that shows what the last blow took. A villager is a name
 *  alone. A foe weak enough for the snare turns the snare's jade, as its nametag does (game/nametagData.js). It reads the store's targetEntity, mirrored from the aim cone by player/mirror.ts. */
export const TargetFrame = React.memo(() => {
  const t = useT();
  const target = useGameStore((s) => s.targetEntity);
  if (!target) return null;
  const villager = target.type === 'villager';
  const frac = Math.max(0, Math.min(1, (target.health || 0) / (target.maxHealth || 1)));
  const binds = !target.isAlly && !villager && !target.elite && frac <= SNARE_HP_FRAC;
  return (
    <div data-testid="target-frame" className="foe" data-ally={!!target.isAlly || binds}>
      <div className="foe-name halo">{entityName(t, target)}</div>
      {!villager && (
        <div className="foe-line" key={target.id}>
          <i className="foe-lost" style={{ transform: `scaleX(${frac})` }} />
          <i data-fill style={{ transform: `scaleX(${frac})` }} />
        </div>
      )}
    </div>
  );
});
