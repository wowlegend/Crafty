// letGo.ts: when what a hand holds down has to be let go though nobody tells of the lift. The browser gives a key's or a finger's release to
// whatever is in front by then, and a phone turned in the hand can take the finger away without a word: without this the hero runs on by
// themselves, or stands behind their shield for good and the button hears no other thumb. Each calls `drop`, and returns the way to stop.

/** The window has lost its focus, or the page is put away. */
export function onAway(drop: () => void): () => void {
  const hidden = () => { if (document.visibilityState === 'hidden') drop(); };
  const lost = () => drop();
  // oxlint-disable-next-line crafty/never -- the one place that hears it
  window.addEventListener('blur', lost);
  window.addEventListener('pagehide', lost);
  document.addEventListener('visibilitychange', hidden);
  return () => {
    window.removeEventListener('blur', lost);
    window.removeEventListener('pagehide', lost);
    document.removeEventListener('visibilitychange', hidden);
  };
}

/** The phone is turned: a finger still down is somewhere else on the screen. A browser's bar that slides away is no turn. */
export function onTurned(drop: () => void): () => void {
  const isWide = () => window.innerWidth > window.innerHeight;
  let wide = isWide();
  const turned = () => { if (isWide() !== wide) { wide = !wide; drop(); } };
  window.addEventListener('resize', turned);
  return () => window.removeEventListener('resize', turned);
}

/** Either: for what a finger holds. */
export function onFingerLost(drop: () => void): () => void {
  const off = [onAway(drop), onTurned(drop)];
  return () => { for (const f of off) f(); };
}
