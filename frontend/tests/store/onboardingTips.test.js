import { describe, it, expect } from 'vitest';
import { ONBOARDING_TIPS, replayOnboardingTips } from '../../src/game/onboardingTips.js';
import { toNotification, notificationText } from '../../src/ui/notifications.js';
import { STRINGS } from '../../src/i18n/strings.js';
import { tIn } from '../../src/i18n/i18n.js';

// A new player reads the first two at the start (App.jsx, night/firstFight.ts), and How to Play says all three again.
describe('the first session\'s tips', () => {
  it('reach a player in their own language, as a notice shows them', () => {
    for (const locale of Object.keys(STRINGS)) {
      const shown = ONBOARDING_TIPS.map(({ text, type }) => notificationText(toNotification(text, type), (key, vars) => tIn(locale, key, vars)));
      shown.forEach((line, i) => {
        expect(line).not.toBe(ONBOARDING_TIPS[i].text);
        if (locale !== 'en') expect(line).not.toBe(tIn('en', ONBOARDING_TIPS[i].text));
      });
    }
    expect(tIn('en', ONBOARDING_TIPS[1].text)).toMatch(/blight heart/i);
  });

  it('are said again in order from How to Play, and not at all before the notices are ready', () => {
    const said = [];
    expect(replayOnboardingTips((text) => said.push(text), (fn) => fn())).toBe(3);
    expect(said).toEqual(ONBOARDING_TIPS.map((tip) => tip.text));
    expect(replayOnboardingTips(null)).toBe(0);
  });
});
