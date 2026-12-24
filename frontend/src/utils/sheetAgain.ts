// sheetAgain.ts: a part of the game whose style sheet was lost on the way opens plain, and gets its looks when the sheet comes.
import { askAgain } from './askAgain.ts';

const put = (href: string) => new Promise<void>((come, lost) => {
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href });
  link.onload = () => come();
  link.onerror = () => { link.remove(); lost(new Error(`lost ${href}`)); };
  document.head.append(link);
});

/** Vite fetches a part's style sheet before its script, and with the sheet lost it threw the part away: one file of three kilobytes, dropped as
 *  the world opened, and the page said that something went wrong. */
export function sheetsComeAgain(page: EventTarget, ask: (href: string) => Promise<void> = put) {
  page.addEventListener('vite:preloadError', (e) => {
    const href = /\S+\.css$/.exec((e as Event & { payload?: Error }).payload?.message ?? '')?.[0];
    if (!href) return;
    e.preventDefault();
    askAgain(() => ask(href)).catch(() => {}); // plain for good
  });
}
