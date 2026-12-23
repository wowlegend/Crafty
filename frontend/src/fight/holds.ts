// holds.ts: how long a blow holds the two who meet, ms, by its force. The sound times what comes after contact by it (audio/fightSound.ts):
// a great blow lands twice, once as it meets the body and once as the hold lets go and the body is thrown.
export const HOLD_MS = { 1: 35, 2: 60, 3: 120, 4: 185, 5: 240 } as const;
