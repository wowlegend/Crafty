// The thick grass on a device where it has never been seen to work (a phone's Safari cannot be tried from a workflow): should the page be
// closed under it, or the card be lost, while it is made or its first pictures are drawn, this device goes back to the painted grass by itself.
const KEY = 'crafty_grass_trying', WEEK = 7 * 86_400_000;
/** It has stood this long and nothing went wrong: whatever ends the page later is not the grass. */
export const PROVED_MS = 20_000;

const kept = () => { try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; } };
const keep = (at: number) => { try { if (at) localStorage.setItem(KEY, String(at)); else localStorage.removeItem(KEY); } catch { /* a page that may keep nothing tries again each visit */ } };

// A page that ends in the ordinary way says so (below). One that left this behind was ended by the browser.
const at = kept();
export const firstTime = {
  /** The painted grass stays: for a week after a page died, for this visit after a card was lost. */
  barred: at > 0 && Math.abs(Date.now() - at) < WEEK,
  trying: false, sure: false,
  begins() { if (this.barred || this.trying || this.sure) return; this.trying = true; keep(Date.now()); },
  over() { if (!this.trying) return; this.trying = false; keep(0); },
  /** It stood long enough. */
  proved() { this.over(); this.sure = true; },
  /** The card went away. After its first pictures that is somebody else's doing. */
  lost() { if (!this.trying) return; this.over(); this.barred = true; },
};
globalThis.addEventListener?.('pagehide', () => firstTime.over());
// A phone also ends a page that is out of sight without a word.
globalThis.document?.addEventListener?.('visibilitychange', () => { if (document.hidden) firstTime.over(); });
