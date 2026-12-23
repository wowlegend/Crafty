import React from 'react';
import { useGameStore } from '../store/useGameStore';
import { useT } from '../i18n/i18n.js';
import { StatBar } from './primitives/index.js';
import { EMBER_MAX, emberMarks } from '../game/ember.js';
import { KEY_MAP } from '../game/keyMap.ts';
import { cn } from './primitives/cn.js';

// The one Aspect meter's bar (game/ember.js), in the HUD's stat stack. Hidden at zero, so an empty bar takes no room
// and a capture state, which never banks, draws nothing. It shows before any Aspect is unlocked: a bar that fills from
// the first day kill points a new player at the Talents panel. Each unlocked verb's price is a mark on the track, lit
// once the bar pays for it (the four retired bars named their verbs at their prices). The marks alone cannot say which
// verb is which: on a phone's 30 px track the 25, 30 and 35 sit within 3 px. So under the track each unlocked verb has a
// chip with its key, the letter the touch Aspect ring shows too, lit once the bar pays for that verb. The fuse rides
// the snare's key and keeps only its mark.
export const EmberBar = React.memo(function EmberBar() {
  const ember = useGameStore((s) => s.ember);
  const talents = useGameStore((s) => s.unlockedTalents);
  const t = useT();
  if (!(ember > 0)) return null;
  const priced = emberMarks(talents);
  const marks = priced.map((m) => ({ at: m.cost / EMBER_MAX, lit: ember >= m.cost, cost: m.cost }));
  const chips = priced.filter((m) => m.verb !== 'fuse').map((m) => {
    const row = KEY_MAP.find((r) => r.verb === m.verb);
    return { verb: m.verb, key: row.key, label: t(row.labelKey), cost: m.cost, lit: ember >= m.cost };
  });
  const bar = (
    <StatBar kind="ember" data-testid="ember-bar" value={ember} max={EMBER_MAX} icon="fire"
      label={t('hud.ember')} showValue slim marks={marks} className="w-full" />
  );
  if (!chips.length) return bar;
  return (
    <div className="flex flex-col gap-0.5 w-full">
      {bar}
      <div data-testid="ember-verbs" className="flex gap-1 pl-5">
        {chips.map((c) => (
          <span key={c.verb} data-testid="ember-verb" data-verb={c.verb} data-cost={c.cost} data-lit={c.lit} title={`${c.label} (${c.cost})`}
            className={cn('h-3.5 min-w-[14px] px-0.5 rounded-sm border border-ink text-[10px] leading-none font-bold flex items-center justify-center',
              c.lit ? 'bg-ember text-text-inverse' : 'bg-track text-text/50')}>
            {c.key}
          </span>
        ))}
      </div>
    </div>
  );
});
