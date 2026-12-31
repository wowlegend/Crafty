import { useGameStore } from '../store/useGameStore.jsx';
import { useT } from '../i18n/i18n.ts';
import { Standstill } from './Standstill.tsx';
import { goToWorld } from '../game/worldSwitch.ts';

// Another tab has saved this world, or deleted it, and this one saves nothing more (store/save.ts): to play on would be to play for nothing. The button loads
// the newer save. Where the browser refuses the note that names the world, or the world is gone, it is a plain reload, which goes on with the newest world.
export function SlotConflictPanel() {
  const t = useT();
  const conflict = useGameStore((s) => s.slotConflict);
  if (!conflict) return null;
  // Solid: the world under it is no longer saved.
  return <Standstill solid role="alertdialog" testId="slot-conflict-panel" actionTestId="slot-conflict-reload" text={t(conflict.deleted ? 'save.deletedInTab' : 'save.otherTab')} action={t('ui.reload')} onAction={() => goToWorld({ world: conflict.id }, true)} />;
}
