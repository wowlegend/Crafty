// The fight's two views as a player picks them: behind the hero, or through the hero's eyes. fight/viewPick.ts keeps
// which one.
import { Button, Icon } from './primitives/index.js';
import { useT } from '../i18n/i18n.js';
import type { View } from '../fight/viewPick.ts';

const VIEWS = [['behind', 'shoulder', 'set.view.behind'], ['eyes', 'eye', 'set.view.eyes']] as const;

/** What the corner button wears: the view a press goes to. */
export const viewIcon = (view: View) => (view === 'behind' ? 'eye' : 'shoulder');

/** The row in Settings, beside the other dials. */
export function ViewRow({ view, onPick }: { view: View; onPick: (view: View) => void }) {
  const t = useT();
  return (
    <div className="set-row set-row-wide">
      <b>{t('set.view')}</b><small>{t('set.view.what')}</small>
      <div className="set-ctl">
        <div className="flex gap-2" role="group" aria-label={t('set.view')}>
          {VIEWS.map(([id, icon, name]) => (
            <Button key={id} variant="secondary" size="sm" className="min-h-[44px]" aria-pressed={view === id} data-testid={`view-${id}`} onClick={() => onPick(id)}>
              <Icon name={icon} size={20} /> {t(name)}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
