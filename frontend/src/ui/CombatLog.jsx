import React, { useEffect, useRef, useState } from 'react';
import { isCaptureMode } from '../devtest/captureMode';
import { isTouchUIMode } from '../input/touchDevice.ts';
import { Icon } from './primitives/index.js';
import { useT } from '../i18n/i18n.js';
import { notificationText } from './notifications.js';

// A compact bottom-left combat log: the "what just happened" read for the notices whose toast has already gone. A notice
// is on screen once at a time: in the toast stack while it is live (QuestSystem.jsx addNotification, TOAST_MS), then
// here for LOG_MS after it leaves, the newest LOG_CAP at most. It drew the live list itself until the first real-GPU
// dragon frames showed every notice twice at once, the dusk warning top right and bottom left (item 859).
// Capture-SUPPRESSED (returns null) so the deterministic visual baselines stay byte-identical. A keyboard's only: on
// touch the joystick and the tray hold the left edge it would sit on (DECISIONS 2026-10-29 item 92).
// The type->icon/colour maps mirror QuestSystem's NOTIF_ICON/NOTIF_STATUS so the log reads
// consistently with the corner toasts (same glyph per event type; lucide names verified in use there).
const TYPE_COLOR = {
  quest: 'text-success', achievement: 'text-accent', reward: 'text-success',
  loot: 'text-info', danger: 'text-danger', warn: 'text-warn', warning: 'text-warn',
  success: 'text-success', info: 'text-text-muted',
};
const TYPE_ICON = {
  quest: 'check', achievement: 'trophy', reward: 'gift', loot: 'gift',
  danger: 'skull', warn: 'warning', warning: 'warning', success: 'check', info: 'sparkles',
};

/** How long a notice stays in the log after its toast leaves, ms, and how many lines the log holds. */
export const LOG_MS = 20000;
export const LOG_CAP = 8;

const NO_NOTICES = [];

/**
 * PURE. The log after the live list changed from `prevLive` to `live` at `now`: each notice that left the live list
 * joins `past` (oldest first) stamped `now`, entries LOG_MS old drop out, and the newest `cap` stay. Entries are
 * { n, leftAt }. With both lists empty it only drops the old.
 */
export function nextLog(past, prevLive, live, now, { ms = LOG_MS, cap = LOG_CAP } = {}) {
  const liveIds = new Set(live.map((n) => n.id));
  const known = new Set(past.map((e) => e.n.id));
  const left = prevLive.filter((n) => !liveIds.has(n.id) && !known.has(n.id)).map((n) => ({ n, leftAt: now }));
  return [...past, ...left].filter((e) => now - e.leftAt < ms).slice(-cap);
}

export const CombatLog = React.memo(({ notifications = NO_NOTICES }) => {
  const t = useT();
  const prevLive = useRef(notifications);
  const [log, setLog] = useState([]);
  useEffect(() => {
    if (prevLive.current === notifications) return;
    const before = prevLive.current;
    prevLive.current = notifications;
    const at = Date.now();
    setLog((past) => nextLog(past, before, notifications, at));
  }, [notifications]);
  useEffect(() => {
    if (log.length === 0) return undefined;
    // Wake when the oldest line's time is up, so the log empties on its own while no notice comes.
    const id = setTimeout(() => setLog((past) => nextLog(past, NO_NOTICES, NO_NOTICES, Date.now())),
      Math.max(0, log[0].leftAt + LOG_MS - Date.now()) + 1);
    return () => clearTimeout(id);
  }, [log]);
  if (isCaptureMode() || isTouchUIMode()) return null;
  const lines = log.map((e) => e.n);
  if (lines.length === 0) return null;
  return (
    // Above the vitals in the bottom-left corner (HUD.jsx Vitals: 16 px up and 58 px tall, lifted to 88 px up under
    // 808 px wide, where the hotbar would meet them).
    <div data-testid="combat-log" className="absolute bottom-[136px] min-[641px]:max-[1040px]:bottom-[256px] max-[640px]:bottom-[216px] left-4 z-10 pointer-events-none space-y-0.5 max-w-[320px]">
      {lines.map((n) => (
        // text-shadow + icon drop-shadow keep the quiet (no-panel) feed legible over ANY world backdrop
        // (e.g. green "Quest Complete" over bright grass) without a heavy toast panel.
        <div key={n.id} className="flex items-center gap-1.5 text-[11px] font-medium opacity-90"
             style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,0.85)' }}>
          <Icon name={TYPE_ICON[n.type] || 'sparkles'} size={11} className={`flex-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] ${TYPE_COLOR[n.type] || 'text-text-muted'}`} />
          <span className={TYPE_COLOR[n.type] || 'text-text'}>{notificationText(n, t)}</span>
        </div>
      ))}
    </div>
  );
});
