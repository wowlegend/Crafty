import React from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import { useT } from '../i18n/i18n.ts';
import { entityName } from '../game/creatureName.ts';
import { usePad } from '../input/pad.ts';
import { isTouchUIMode } from '../input/touchDevice.ts';
import { Icon, Key } from './primitives/index.ts';

/** The one you are aiming at: its name, and its health as a line that shows what the last blow took. A villager is a name
 *  alone. A foe weak enough for the snare turns the snare's jade, as its nametag does (game/nametagData.ts). It reads the store's targetEntity, mirrored from the aim cone by player/mirror.ts. */
export const TargetFrame = React.memo(() => {
  const t = useT(), pad = usePad();
  const target = useGameStore((s) => s.targetEntity);
  if (!target || target.great || target.nameKey === 'mission.lord') return null; // one with a name has the bar at the top (GreatBar.tsx, night/lords/hud.tsx)
  const villager = target.type === 'villager';
  const frac = Math.max(0, Math.min(1, (target.health || 0) / (target.maxHealth || 1)));
  return (
    <div data-testid="target-frame" className="foe" data-ally={target.isAlly || target.binds}>
      <div className="foe-name halo">{entityName(t, target)}</div>
      {!villager && (
        <div className="foe-line" key={target.id}>
          <i className="foe-lost" style={{ transform: `scaleX(${frac})` }} />
          <i data-fill style={{ transform: `scaleX(${frac})` }} />
        </div>
      )}
      {target.binds && <div className="foe-bind halo" data-testid="foe-bind">{isTouchUIMode() && !pad ? <Icon name="tether" size={20} /> : <Key>X</Key>}{t('bind.now')}</div>}
    </div>
  );
});
