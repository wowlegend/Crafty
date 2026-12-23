// bloodViews.tsx — the count a blood moon's night keeps on the HUD: what the player at this browser has felled, and the
// coins and crates that dropped. Three small lines under the purse (HUD.jsx BloodTallySlot), which a small screen has no room for.
import { useGameStore } from '../store/useGameStore.jsx';
import { Icon } from '../ui/primitives/index.ts';
import type { IconName } from '../ui/primitives/Icon.tsx';
import { useT } from '../i18n/i18n.ts';
import { tallyOf } from './tally.ts';

export function BloodTally() {
  const t = useT();
  const { felled, coins, crates } = useGameStore(tallyOf);
  const row = (icon: IconName, n: number, won = false) => <div data-won={won}>{n}<Icon name={icon} size={18} /></div>;
  return (
    <div data-testid="blood-tally" role="img" aria-label={t('hud.bloodTally', { felled, coins, crates })} className="blood-tally num halo">
      {row('skull', felled)}
      {row('coins', coins)}
      {row('chest-closed', crates, crates > 0)}
    </div>
  );
}
