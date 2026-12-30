// insideApp.ts: whether the page is open inside another app. A link tapped in YouTube, Instagram or WeChat opens in a browser of that app's
// own, which keeps what is saved there to itself: a player who comes back by Safari or Chrome finds none of it. Those apps give their
// browser no name to go by, so it is known by what a real one always says and theirs leaves out, or by the app's own mark.
const APPS = /FBA[NV]|FB_IAB|Instagram|GSA\/|YouTube|ios\.youtube|Line\/|MicroMessenger|QQ\/|Weibo|musical_ly|Bytedance|TikTok|Snapchat|Twitter|LinkedInApp|Discord|Barcelona|KAKAOTALK/i;
export type Inside = 'ios' | 'android';

type Browser = { userAgent: string; standalone?: boolean; maxTouchPoints?: number };
/** An iPhone or an iPad, which says it is a Mac. */
export const isIos = ({ userAgent: ua, maxTouchPoints = 0 }: Browser = navigator) => /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);

export function insideApp(browser: Browser = navigator): Inside | null {
  const { userAgent: ua, standalone } = browser;
  if (/Android/.test(ua)) return /; wv\)/.test(ua) || APPS.test(ua) ? 'android' : null;
  return isIos(browser) && standalone !== true && (!/Safari\//.test(ua) || APPS.test(ua)) ? 'ios' : null;
}

/** `url` as an address that opens in the phone's own browser. Not every app lets it through: the way by its menu is said beside it. */
export const outOf = (inside: Inside, url: string) => (inside === 'ios' ? `x-safari-${url}` : `${url.replace(/^https?:/, 'intent:')}#Intent;scheme=https;end`);
