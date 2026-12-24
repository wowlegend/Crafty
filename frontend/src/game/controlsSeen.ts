// controlsSeen.ts: whether this browser has opened the controls panel once, and shown the first card of controls. Beside the save and not in it: it
// belongs to the person here, not to a world.
const KEY = 'crafty_controls_seen';
const CARD_KEY = 'crafty_controls_card_done';

const read = (k: string) => { try { return globalThis.localStorage?.getItem(k) === '1'; } catch { return false; } };
const write = (k: string) => { try { globalThis.localStorage?.setItem(k, '1'); } catch { /* storage blocked: it returns next session */ } };

export const readControlsSeen = () => read(KEY);
export const writeControlsSeen = () => write(KEY);
export const readControlsCardDone = () => read(CARD_KEY);
export const writeControlsCardDone = () => write(CARD_KEY);
/** Both, as the store holds them: read as it is made, and again when worlds that came along may have brought them (index.tsx). */
export const readControls = () => ({ controlsSeen: readControlsSeen(), controlsCardDone: readControlsCardDone() });
