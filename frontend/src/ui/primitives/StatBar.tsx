import type { ComponentProps } from 'react';
import { cn } from './cn.ts';
import { Icon, type IconName } from './Icon.tsx';
import { isCaptureMode } from '../../devtest/captureMode';
import { ON_WORLD_TEXT } from '../onWorldText.js';

// Bold-flat stat bar (comp): an optional small colored game-icon to the LEFT, then an
// inset track (deep groove + 4px ink frame + hard offset) with a flat saturated fill
// and a tabular-nums value. Fill color tracks the kind (health=danger/red,
// mana=info/blue, xp=accent/gold, ember=ember-gold). Fill width is clamped 0..100%.
//
// `slim`: the HUD at rest (DECISIONS 2026-10-29 item 99). A 14 px row: a 10 px track with no offset shadow, and the label
// and value beside it on the world in ink-outlined type (ui/onWorldText.js), since a track that thin holds no text.
// `marks` (slim only): notches on the track, each { at: 0..1 of the track, lit, cost }, drawn 2 px wide centred on `at`;
// a lit one bright, an unlit one dim (ui/EmberBar.jsx marks the Aspect verbs' prices).
const FILL = { health: 'bg-danger', mana: 'bg-info', xp: 'bg-accent', ember: 'bg-ember' };
const ICON_COLOR = { health: 'text-danger', mana: 'text-info', xp: 'text-accent', ember: 'text-ember' };

type StatBarProps = ComponentProps<'div'> & {
  kind?: keyof typeof FILL; value?: number; max?: number; showValue?: boolean; label?: string; icon?: IconName; slim?: boolean;
  marks?: { at: number; lit: boolean; cost: number }[];
};

export function StatBar({ kind = 'health', value = 0, max = 100, showValue = false, label, icon, slim = false, marks, className, ...props }: StatBarProps) {
  const pct = Math.max(0, Math.min(1, max > 0 ? value / max : 0)) * 100;
  const shown = Math.round(Math.max(0, Math.min(value, max)));
  const fill = <div data-fill className={cn('h-full', FILL[kind] || 'bg-accent', !isCaptureMode() && 'transition-[width] duration-300 ease-out')} style={{ width: `${pct}%` }} />;
  if (slim) {
    return (
      <div className={cn('inline-flex items-center gap-1.5 h-3.5', className)} {...props}>
        {icon && <Icon name={icon} size={14} className={cn('flex-none', ICON_COLOR[kind] || 'text-accent')} />}
        <div className="relative h-2.5 flex-1 bg-track rounded-sm border border-ink overflow-hidden">
          {fill}
          {marks?.map((m) => (
            <span key={m.cost} data-testid={`${kind}-mark`} data-cost={m.cost} data-lit={m.lit}
              className={cn('absolute inset-y-0 w-0.5', m.lit ? 'bg-text' : 'bg-text/40')} style={{ left: `calc(${m.at * 100}% - 1px)` }} />
          ))}
        </div>
        {(showValue || label) && (
          <span className="flex-none text-[11px] leading-none font-bold text-text whitespace-nowrap" style={ON_WORLD_TEXT}>
            {label && <span className="mr-1">{label}</span>}
            {showValue && <span className="tabular-nums">{shown}/{max}</span>}
          </span>
        )}
      </div>
    );
  }
  return (
    <div className={cn('inline-flex items-center gap-2', className)} {...props}>
      {icon && <Icon name={icon} size={18} className={ICON_COLOR[kind] || 'text-accent'} />}
      <div className="relative h-5 flex-1 bg-track rounded-md border-chrome border-ink shadow-elev-sm overflow-hidden">
        {fill}
        {(showValue || label) && (
          <div className="absolute inset-0 flex items-center justify-center text-xs font-body text-text">
            {label && <span className="mr-1">{label}</span>}
            {showValue && <span className="tabular-nums">{shown}/{max}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
