import { useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import { getInput } from '../input/inputState.ts';
import { settled } from '../game/road.ts';
import { stance } from '../game/stanceState.ts';
import { hudModeNow } from './hudLayout.ts';
import { useShownNotices } from './useNotices.ts';

/** How long a player stands and only looks before the screen clears for the view. */
export const HUSH_MS = 7000;
const LOOK_EVERY_MS = 500;

/** PURE. Whether nothing on screen is wanted: well, nobody about to strike, nothing to take or answer, no first lesson
 *  still up and no word of a mission (it points at the compass). Until the first night is behind (road.ts) what to do now is always wanted. */
export const atEase = (s: { playerHealth: number; maxHealth?: number; controlsSeen: boolean; controlsCardDone: boolean; targetEntity: unknown; coach?: unknown; missionCard?: unknown }, threatened: boolean, touch: boolean, newcomer = false) =>
  !threatened && !newcomer && !s.targetEntity && !s.coach && !s.missionCard && s.playerHealth >= (s.maxHealth ?? 100) * 0.6 && (touch || s.controlsSeen || s.controlsCardDone);

/** True while the player stands in play and only looks: no key down, no stick held out and nothing pressed for HUSH_MS, and at ease. The mouse
 *  may look round; anything pressed brings the screen back at once. */
export function useHush(live: boolean, touch: boolean): boolean {
  const [hush, setHush] = useState(false);
  useEffect(() => {
    if (!live) return undefined;
    const down = new Set<string>();
    let since = performance.now();
    const wake = () => { since = performance.now(); setHush(false); };
    const press = (e: Event) => { const code = (e as KeyboardEvent).code; if (code) down.add(code); wake(); };
    const lift = (e: Event) => { down.delete((e as KeyboardEvent).code); since = performance.now(); };
    const drop = () => { down.clear(); };
    // A finger on the glass is looking or playing, and a phone cannot tell which: either brings the screen back.
    const wakes = ['mousedown', 'wheel', 'touchstart', 'touchmove'] as const;
    window.addEventListener('keydown', press, true);
    window.addEventListener('keyup', lift, true);
    window.addEventListener('blur', drop);
    for (const e of wakes) window.addEventListener(e, wake, { capture: true, passive: true });
    // An upright phone draws the news inside what fades (HUD.tsx): a new line brings it back.
    const told = useShownNotices.subscribe((s, was) => { if (s.notices.length > was.notices.length && hudModeNow() === 'phone') wake(); });
    const id = setInterval(() => {
      const s = useGameStore.getState();
      const calm = atEase(s, stance.engaged || (!!s.giantFight && s.missionHere === 'giant'), touch, !settled(s));
      if (!calm || getInput().stick) wake(); // a stick held out sends no event
      else if (!down.size && performance.now() - since >= HUSH_MS) setHush(true);
    }, LOOK_EVERY_MS);
    return () => {
      clearInterval(id);
      told();
      setHush(false);
      window.removeEventListener('keydown', press, true);
      window.removeEventListener('keyup', lift, true);
      window.removeEventListener('blur', drop);
      for (const e of wakes) window.removeEventListener(e, wake, { capture: true });
    };
  }, [live, touch]);
  return hush;
}
