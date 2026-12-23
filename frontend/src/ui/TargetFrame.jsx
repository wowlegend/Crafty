import React from 'react';
import { useGameStore } from '../store/useGameStore';
import { useT } from '../i18n/i18n.js';
import { mobNoun } from '../game/questText.js';
import { npcName } from './npcName.js';

/** The one you are aiming at: its name, and its health as a line that shows what the last blow took. A villager is a name
 *  alone. A foe weak enough for the snare turns the snare's jade, as its nametag does (game/nametagData.js). It reads the store's targetEntity, mirrored from the aim cone by Components.jsx. */
export const TargetFrame = React.memo(() => {
  const t = useT();
  const locale = useGameStore((s) => s.locale) || 'en';
  const target = useGameStore((s) => s.targetEntity);
  if (!target) return null;
  const villager = target.type === 'villager';
  const frac = Math.max(0, Math.min(1, (target.health || 0) / (target.maxHealth || 1)));
  const binds = !target.isAlly && !villager && !target.elite && frac <= useGameStore.getState().getVerbMods().snareHpFrac;
  return (
    <div data-testid="target-frame" className="foe" data-ally={!!target.isAlly || binds}>
      <div className="foe-name halo">{villager ? npcName(t, null, target.name) : target.name && target.name !== target.type ? target.name : mobNoun(t, locale, target.type, 1)}</div>
      {!villager && (
        <div className="foe-line" key={target.id}>
          <i className="foe-lost" style={{ transform: `scaleX(${frac})` }} />
          <i data-fill style={{ transform: `scaleX(${frac})` }} />
        </div>
      )}
    </div>
  );
});
