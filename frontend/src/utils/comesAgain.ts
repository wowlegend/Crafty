// comesAgain.ts: what the page itself asks for, and a browser asks for once: a part's style sheet, and the pictures on it.
import { askAgain, WAITS_MS } from './askAgain.ts';

const put = (href: string) => new Promise<void>((come, lost) => {
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href });
  link.onload = () => come();
  link.onerror = () => { link.remove(); lost(new Error(`lost ${href}`)); };
  document.head.append(link);
});

/** Vite fetches a part's style sheet before its script, and with the sheet lost it threw the part away: one file of three kilobytes, dropped as
 *  the world opened, and the page said that something went wrong. The part opens plain now, and gets its looks when the sheet comes. */
export function sheetsComeAgain(page: EventTarget, ask: (href: string) => Promise<void> = put) {
  page.addEventListener('vite:preloadError', (e) => {
    const href = /\S+\.css$/.exec((e as Event & { payload?: Error }).payload?.message ?? '')?.[0];
    if (!href) return;
    e.preventDefault();
    askAgain(() => ask(href)).catch(() => {}); // plain for good
  });
}

/** An item, a face or a coin whose picture was lost was a hole in the bag for as long as the page stood. */
export function picturesComeAgain(page: EventTarget) {
  const lost = new WeakMap<EventTarget, number>();
  page.addEventListener('error', ({ target }) => {
    const picture = target as HTMLImageElement | null, times = picture && lost.get(picture) || 0, wait = WAITS_MS[times];
    if (picture?.tagName !== 'IMG' || wait === undefined) return;
    lost.set(picture, times + 1);
    const { src } = picture;
    setTimeout(() => { if (picture.isConnected && picture.src === src) picture.src = src; }, wait);
  }, true); // it does not bubble
}
