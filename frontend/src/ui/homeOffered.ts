// Whether the title has said its one word about the home screen icon (ui/HomeScreenPage.tsx), kept for this browser.
const KEY = 'crafty_home_offered';
let here = false;
export const homeOffered = () => { try { return here || localStorage.getItem(KEY) === '1'; } catch { return here; } };
export const markHomeOffered = () => { here = true; try { localStorage.setItem(KEY, '1'); } catch { /* storage blocked: said again next visit */ } };
