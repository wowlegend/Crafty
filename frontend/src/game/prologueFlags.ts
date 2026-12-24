// prologueFlags.ts: who meets the cold Hearth: a new player, once. Either key says that this one is not new. Read at boot, before App writes the second one:
// read after that, every new player would seem to come back.

export const PROLOGUE_FLAG_KEY = 'crafty_prologue_v1';
export const LEGACY_ONBOARDED_KEY = 'crafty_onboarded';

/** Where storage cannot be read the answer is no: such a player could not keep the kindling, and would meet a cold Hearth on every visit. */
export function readPrologueEligible(): boolean {
  try {
    return localStorage.getItem(PROLOGUE_FLAG_KEY) === null && localStorage.getItem(LEGACY_ONBOARDED_KEY) === null;
  } catch {
    return false;
  }
}
