import { useGameStore } from '../store/useGameStore.jsx';
import { useT } from '../i18n/i18n.ts';
import { Standstill } from './Standstill.tsx';
import { recoverFromContextLoss } from '../game/contextRecovery.ts';
import { sessionStore } from '../game/worldSwitch.ts';
import { reloadPage } from '../game/pageReload.ts';

// THE WAY BACK FROM A LOST WEBGL CONTEXT (plan docs/superpowers/plans/2026-10-27-crafty-steady-cool.md, item e).
// GameScene marks isWebGLContextLost on `webglcontextlost` and clears it on `webglcontextrestored`; until now nothing
// read it, so a lost context left a black canvas under a live HUD. This is DERIVED FROM STATE (the resume overlay's
// rule: a surface that a state predicate shows cannot be bypassed by a path nobody thought of). The whole panel is the
// tap target: save, leave the note, reload, and the boot loads that world again (game/worldBoot.js).
// If the browser restores the context on its own, the flag clears — once three has drawn a frame since (GameScene,
// game/contextRecovery.js whenDrawnAgain) — and the panel goes away.

/** `reload` is a seam for the gate; the page reload by default. */
export function ContextLossPanel({ reload = reloadPage }: { reload?: () => void }) {
  const t = useT();
  const lost = useGameStore((s) => s.isWebGLContextLost);
  const returning = useGameStore((s) => s.graphicsReturning);
  // The title has its own way back (ui/title/TitleScreen.jsx), and nothing on it is lost with the graphics.
  const covered = useGameStore((s) => s.titleCovering);
  if (!lost || covered) return null;
  // The game is getting its picture back by itself (game/contextRecovery.ts onDeviceLost): it takes a second or two.
  if (returning) return <Standstill solid late role="alertdialog" testId="graphics-returning" text={t('ui.graphicsReturning')} />;
  const resume = () => recoverFromContextLoss({ getState: useGameStore.getState, storage: sessionStore(), reload });
  // Solid: the canvas under it is black or stale. The whole screen is the tap target, and the button's own click bubbles to
  // it, so the recovery runs exactly once.
  return <Standstill solid role="alertdialog" testId="context-loss-panel" actionTestId="context-loss-resume" text={t('ui.contextLost')} action={t('ui.resume')} onPress={resume} />;
}
