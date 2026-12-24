// firstWords.ts: the language the page is first read in.
import { loadSettings } from '../../game/settingsPersist.ts';
import { loadZhStrings } from '../../i18n/strings.ts';
import { useGameStore } from '../../store/useGameStore.tsx';

/** Who picked Chinese reads the title in it from the first picture: its lines are a download of their own, and asked for once the title was up
 *  they turned it before the player's eyes. Null where nothing is to be waited for. On a line that will not bring them in `most` the title comes in
 *  English, and turns when they are here. */
export function firstWords(most = 1000): Promise<void> | null {
  let picked: string | undefined;
  try { picked = loadSettings(localStorage).locale; } catch { return null; } // storage blocked
  if (picked !== 'zh-CN') return null;
  useGameStore.getState().setLocale(picked);
  return Promise.race([loadZhStrings().catch(() => {}), new Promise<void>((go) => { setTimeout(go, most); })]);
}
