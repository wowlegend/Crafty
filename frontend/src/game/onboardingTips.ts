// onboardingTips.ts: the first session's goal and loop, for the start (App.tsx) and over the keys on How to Play (ui/ControlsPanel.tsx).
import type { NoticeKind } from '../store/gameState.ts';
import type { Line } from '../i18n/i18n.ts';

export const ONBOARDING_TIPS: readonly { text: Line; type: NoticeKind }[] = [
  { text: 'notice.tip.loop', type: 'info' },
  { text: 'notice.tip.goal', type: 'quest' },
  { text: 'notice.tip.dodge', type: 'info' },
];
