// onboardingTips.ts: the first session's goal and loop, one source for the start (App.jsx, night/firstFight.ts) and for How to Play,
// which says them again. `text` is a dictionary key (i18n/strings.js), so a player reads them in their own language.
import type { AddNotification, NoticeKind } from '../store/gameState.ts';
import type { Line } from '../i18n/i18n.ts';

export const ONBOARDING_TIPS: readonly { text: Line; type: NoticeKind }[] = [
  { text: 'notice.tip.loop', type: 'info' },
  { text: 'notice.tip.goal', type: 'quest' },
  { text: 'notice.tip.dodge', type: 'info' },
];

// Re-show the tips through the notification bus (`add` = store.addNotification). Staggered so the two
// toasts don't overlap. `schedule` is injectable for tests. Returns how many were queued (0 if no bus).
export function replayOnboardingTips(add: AddNotification | null | undefined, schedule: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms)): number {
  if (typeof add !== 'function') return 0;
  ONBOARDING_TIPS.forEach((tip, i) => schedule(() => add(tip.text, tip.type), i * 2600));
  return ONBOARDING_TIPS.length;
}
