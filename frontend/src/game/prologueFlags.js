// prologueFlags.js — who meets the cold Hearth (W3-A D2; the first-minute plan's D5 eligibility). Boot chunk: the
// storage keys and the one predicate, nothing else, so the night chunk's kindle code stays out of index.
//
// A profile meets the prologue once. Any prologue flag, the legacy onboarding key (a profile from before the prologue,
// or one that kindled), or a perf probe (a URL read at boot) means it does not. Read once at boot, before App's
// onboarding effect writes the legacy key at world build: read after that write, every new player would read as
// returning. Capture mode is not an input; the harness enters it after boot (devtest/captureMode.js).
import { isPerfProbe } from '../devtest/perfProbe.js';

export const PROLOGUE_FLAG_KEY = 'crafty_prologue_v1';
export const LEGACY_ONBOARDED_KEY = 'crafty_onboarded';

/** PURE. True only for a profile with no prologue flag, no legacy onboarding key and no perf probe. */
export function prologueEligible({ flag, legacyOnboarded, perfProbe }) {
  return flag == null && legacyOnboarded == null && perfProbe !== true;
}

/** This page's eligibility, read from localStorage now. Storage that cannot be read means ineligible: a player whose
 *  storage is blocked could never keep the kindle, and would meet a cold Hearth on every visit. */
export function readPrologueEligible() {
  try {
    return prologueEligible({
      flag: localStorage.getItem(PROLOGUE_FLAG_KEY),
      legacyOnboarded: localStorage.getItem(LEGACY_ONBOARDED_KEY),
      perfProbe: isPerfProbe(),
    });
  } catch {
    return false;
  }
}
