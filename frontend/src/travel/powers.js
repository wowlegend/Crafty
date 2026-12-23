// powers.js: whether the player owns a way to travel, 'glider' or 'hook'. The one switch: every reader asks here.
// `?travel=1` hands both out (a developer's, and the look tools'); `?travel=0` takes both away.
import { GameMethods } from '../GameMethods.js';

const forced = (() => {
  try { return new URLSearchParams(globalThis.location?.search ?? '').get('travel'); } catch { return null; }
})();

/** @param {'glider'|'hook'} name */
export function hasPower(name) {
  if (forced !== null) return forced !== '0';
  return !!GameMethods.hasPower?.(name);
}
