// pageAtTop.ts: the game is one screen and has nothing to scroll, and an iPhone's Safari scrolls it all the same. Turned on its side it leaves the
// page where the upright one's bars had it: the picture 110 points too high, its first line cut off and a bare strip under it, until the page is
// put back. A keyboard that goes leaves it where the line being written was.

/** Safari moves the page some time after it says that the screen has changed. */
const AFTER_MS = [0, 300, 1000];
const WRITTEN = 'textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"])';

/** Puts the page back at its top whenever it was moved, but not from under a keyboard. */
export function keepPageAtTop(page: Window = window) {
  const back = () => { if ((page.scrollY || page.visualViewport?.offsetTop) && !page.document.activeElement?.matches(WRITTEN)) page.scrollTo(0, 0); };
  const soon = () => { for (const ms of AFTER_MS) setTimeout(back, ms); };
  page.addEventListener('scroll', back, { passive: true });
  page.addEventListener('resize', soon);
  page.addEventListener('focusout', soon);
}
