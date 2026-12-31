// wayToDraw.ts: what would draw the game where this browser has no way to: Android's Chrome, which stands beside a browser that has no WebGPU (Firefox, and those that
// other apps open a link in), a newer system on an iPhone, or a newer browser.
import { insideApp, isIos } from '../input/insideApp.ts';

export type Way = 'chrome' | 'ios' | 'newer';
export function wayToDraw(browser: { userAgent: string; maxTouchPoints?: number } = navigator): Way {
  const { userAgent: ua } = browser;
  if (isIos(browser)) return 'ios';
  return /Android/.test(ua) && (insideApp(browser) || !/Chrome\//.test(ua)) ? 'chrome' : 'newer';
}
/** `url` in Android's Chrome. Where there is none the phone offers it. */
export const inChrome = (url: string) => `${url.replace(/^https?:/, 'intent:')}#Intent;scheme=https;package=com.android.chrome;end`;
/** The address that was opened, an invitation and all: what the page has turned its own into since says nothing of that. */
export function openedAt(): string {
  const was = performance.getEntriesByType?.('navigation')[0]?.name;
  return was && URL.canParse(was) && new URL(was).origin === location.origin ? was : location.href;
}
