import { useGameStore } from '../store/useGameStore.jsx';
import { useT } from '../i18n/i18n.ts';
import { Standstill } from './Standstill.tsx';
import { goToWorld } from '../game/worldSwitch.ts';

// ANOTHER TAB SAVED THIS WORLD. The store's saveActiveWorld refused to write this tab's older state over it and set
// slotConflict; from then on this tab saves nothing, so playing on here would be play that is never kept. Derived from
// state, as the context-loss panel is, and a covering surface (ui/panelState.js coveringSurfaceUp): input leaves the
// world and the pointer is given back (InputManager), so the button can be clicked. Reload is a world switch to the
// slot: its save is refused too, and the boot loads the newer save. Where sessionStorage refuses the note it reloads as
// a plain visit, which continues the newest world earned in or named: this one, just saved by the other tab, unless it
// is an empty placeholder (game/worldBoot.js latestOwnedWorld). A refused switch would leave a dead button under an
// opaque panel. A world that was deleted in the other tab has no save to go to: the same reload lands on the newest of those left.
export function SlotConflictPanel() {
  const t = useT();
  const conflict = useGameStore((s) => s.slotConflict);
  if (!conflict) return null;
  // Solid, as the context-loss panel is: the world under it is no longer saved.
  return <Standstill solid role="alertdialog" testId="slot-conflict-panel" actionTestId="slot-conflict-reload" text={t(conflict.deleted ? 'save.deletedInTab' : 'save.otherTab')} action={t('ui.reload')} onAction={() => goToWorld({ world: conflict.id }, true)} />;
}
