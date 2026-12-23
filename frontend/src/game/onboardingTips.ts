// onboardingTips.ts: the first session's goal and loop, one source for the start (App.jsx, night/firstFight.ts) and for the
// controls panel, which How to Play opens. `text` is a dictionary key (i18n/strings.js), so a player reads them in their own language.
import type { NoticeKind } from '../store/gameState.ts';

export const ONBOARDING_TIPS: readonly { text: string; type: NoticeKind }[] = [
  { text: 'notice.tip.loop', type: 'info' },
  { text: 'notice.tip.goal', type: 'quest' },
  { text: 'notice.tip.dodge', type: 'info' },
];
