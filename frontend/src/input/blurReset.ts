// blurReset.ts: whoever has the focus gets a held key's release, so on alt-tab the player would run on until the key was pressed again.
import { clearHeldIntents } from './inputState.ts';

/** Let go of what is held whenever the page loses the player. Returns what undoes it. */
export function installBlurReset(): () => void {
  const onVisibility = () => { if (document.visibilityState === 'hidden') clearHeldIntents(); };
  window.addEventListener('blur', clearHeldIntents);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    window.removeEventListener('blur', clearHeldIntents);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
