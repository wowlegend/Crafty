// The one with a name that the player is fighting (game/greatOnes.ts): its name, its hide in its ten plates, and its balance under it, which
// blows fill and which burns down again while it is on its knee. Read from the fight ten times a second.
import React, { useEffect, useRef, useState } from 'react';
import type { Mob } from '../ecs/entity.ts';
import { greatNear } from '../fight/greatFoes.ts';
import { entityName } from '../game/creatureName.ts';
import { BALANCE, balanceNow, isDown, PLATES } from '../game/greatOnes.ts';
import { worldNow } from '../game/worldClock.ts';
import { useT } from '../i18n/i18n.ts';

const NOTCHES = Array.from({ length: PLATES - 1 }, (_, i) => (i + 1) / PLATES);

export const GreatBar = React.memo(function GreatBar() {
  const t = useT();
  const [foe, setFoe] = useState<Mob | null>(null);
  const lost = useRef<HTMLElement>(null), fill = useRef<HTMLElement>(null), balance = useRef<HTMLElement>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let missed = 0;
    const id = setInterval(() => {
      const e = greatNear();
      if (e) { missed = 0; setFoe(e); } else if (++missed > 8) setFoe(null); // a moment behind a pillar is no end of it
      if (!e || !fill.current) return;
      const now = worldNow(), left = `scaleX(${Math.max(0, Math.min(1, e.health / (e.maxHealth || 1))).toFixed(4)})`;
      fill.current.style.transform = left;
      if (lost.current) lost.current.style.transform = left;
      const down = isDown(e, now), firm = !down && (e.firmUntil ?? 0) > now;
      if (balance.current) {
        balance.current.style.transform = `scaleX(${(down ? Math.min(1, ((e.downUntil ?? 0) - now) / BALANCE.downMs) : firm ? 0 : balanceNow(e, now)).toFixed(3)})`;
        balance.current.style.background = down ? 'rgb(var(--ui-accent))' : 'rgb(var(--ui-text))';
      }
      if (box.current) { box.current.dataset.stone = String(!!e.crusted); box.current.dataset.cracked = String(now - (e.plateAt ?? -Infinity) < 320); }
    }, 100);
    return () => clearInterval(id);
  }, []);
  if (!foe) return null;
  return (
    <div ref={box} data-testid="great-bar" className="boss great" role="meter" aria-label={entityName(t, foe)} aria-valuenow={Math.round(foe.health)} aria-valuemin={0} aria-valuemax={foe.maxHealth}>
      <div className="boss-name halo">{entityName(t, foe)}</div>
      <div className="boss-line">
        <i ref={lost} className="boss-lost" /><i ref={fill} data-fill />
        {NOTCHES.map((at) => <span key={at} className="boss-notch great-notch" style={{ left: `${at * 100}%` }} />)}
      </div>
      <div className="boss-balance"><i ref={balance} /></div>
    </div>
  );
});
