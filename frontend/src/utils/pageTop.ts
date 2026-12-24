// pageTop.ts: the page stands at its top. No page of the game scrolls, yet an iPhone turned on its side in play keeps Safari's
// own scroll from before the turn: 110 px of the picture went above the screen, and as much bare page stood under it, until
// the page was asked to scroll once more. A keyboard lifts the page to show what is typed, and may.

/** How long after the page changed size it is looked at again, in ms: the scroll is put back while the screen is turning. */
const LOOKS = [0, 120, 400, 1000, 2000];

export function keepPageAtTop(win: Window, typing: () => boolean) {
  const look = () => {
    if (typing() || (win.visualViewport?.scale ?? 1) > 1.01) return;
    if (win.scrollY < 1 && (win.visualViewport?.offsetTop ?? 0) < 1) return;
    win.scrollTo(0, 1); // from where it believes that it is, a scroll to the top alone may be none
    win.scrollTo(0, 0);
  };
  const soon = () => { for (const ms of LOOKS) win.setTimeout(look, ms); };
  win.addEventListener('resize', soon);
  win.addEventListener('orientationchange', soon);
  win.addEventListener('scroll', soon, { passive: true });
  win.addEventListener('focusout', soon); // the keyboard goes down
  win.visualViewport?.addEventListener('resize', soon);
}
