// halfNumbers.ts: a program of our own that reckons in sixteen bits where the card can. It writes `h` for such a number, and opens with one of
// these two lines. The programs that are built with the game (askAhead.ts) were written for a card that can, and are turned for one that can't.
const CAN = 'enable f16; alias h = f16;', CANNOT = 'alias h = f32;';

export const halfLine = (can: boolean) => (can ? CAN : CANNOT);
/** PURE. The text of a program, for this card. */
export const forCard = (code: string, can: boolean) => (can ? code : code.replace(CAN, CANNOT));
