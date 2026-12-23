// bloodViews.tsx — the count a blood moon's night keeps on the HUD: what the player at this browser has felled, and the
// coins and crates that dropped. Three small lines beside the moon (HUD.jsx BloodTallySlot), which a phone has no room for.
import { useGameStore } from '../store/useGameStore.jsx';
import { Icon } from '../ui/primitives/index.js';
import { ON_WORLD_TEXT } from '../ui/onWorldText.js';
import { useT } from '../i18n/i18n.js';
import { tallyOf } from '../game/bloodTally.ts';

const ON_ICON = { filter: 'drop-shadow(0 1px 1px rgb(var(--ui-ink)))' };

export function BloodTally() {
  const t = useT();
  const { felled, coins, crates } = useGameStore(tallyOf);
  const row = (icon: string, n: number, won = false) => (
    <div className="flex items-center justify-end gap-1.5 h-4">
      <span className={`text-xs leading-none font-bold tabular-nums ${won ? 'text-accent' : 'text-text'}`} style={ON_WORLD_TEXT}>{n}</span>
      <Icon name={icon} size={14} className={`flex-none ${won ? 'text-accent' : 'text-text'}`} style={ON_ICON} />
    </div>
  );
  return (
    <div data-testid="blood-tally" role="img" aria-label={t('hud.bloodTally', { felled, coins, crates })}
      className="absolute z-20 pointer-events-none flex flex-col gap-1" style={{ top: 74, right: 84 }}>
      {row('skull', felled)}
      {row('coins', coins)}
      {row('chest-closed', crates, crates > 0)}
    </div>
  );
}
