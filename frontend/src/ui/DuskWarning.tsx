import { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { isDuskApproaching } from '../game/dayPhase';
import { duskNotice } from '../game/ember.ts';
import { bloodTonight } from '../game/bloodMoon.ts';
import type { Line } from '../i18n/i18n.ts';
import type { NoticeVars } from '../store/gameState.ts';
import { padHeld } from '../input/pad.ts';
import { isTouchUIMode } from '../input/touchDevice';

/**
 * DuskWarning — the actionable "night is coming" pre-warning that completes the siege loop:
 *   PREPARE (this warning) -> the siege horn + 'Night has fallen' AT nightfall -> survive -> dawn chime + reward.
 * The onboarding promises "build by day, survive the night siege", but until now nothing warned the player
 * BEFORE dusk ('Night has fallen' only fires AT the nightfall edge — too late to build defenses).
 *
 * Game-Loop-safe: gameTime changes every tick, so this POLLS on a 1s interval (a reactive subscription to
 * gameTime would re-render every frame). Fires ONE notification on the rising edge into the dusk window, then
 * re-arms once night has fallen (one warning per day). Renders nothing.
 */
export default function DuskWarning() {
  const armed = useRef(true); // ready to warn for the current day; consumed on warn, re-armed at night

  useEffect(() => {
    const id = setInterval(() => {
      const s = useGameStore.getState();
      if (isDuskApproaching(s.gameTime, s.isDay)) {
        if (armed.current) {
          armed.current = false;
          const n: { key: Line; vars?: NoticeVars } = s.bloodViews && bloodTonight(s) ? { key: 'notice.blood.dusk' } : duskNotice(isTouchUIMode() && !padHeld());
          if (n.vars) s.addNotification?.(n.key, 'warn', { vars: n.vars });
          else s.addNotification?.(n.key, 'warn');
        }
      } else if (!s.isDay) {
        armed.current = true; // night has fallen -> re-arm for the next day
      }
    }, 1000);
    return () => clearInterval(id);
  }, []);

  return null;
}
