import { describe, it, expect } from 'vitest';
import { requestHurl, consumeHurlRequest, requestSlam, consumeSlamRequest } from '../../src/game/hurlChannel.js';

// S2-B2-M5 (element-charge transparency) — VERIFIED-BY-CONSTRUCTION since M3, locked here:
// the element of a HURL/SLAM is read from `activeSpell` AT IMPACT (never stored at grab or
// launch), so a mid-hold spell-switch can NEVER desync the verb's element. These gates pin
// the construction so a refactor can't silently regress it.
describe('M5 element-at-impact gates', () => {
  it('the hurl/slam channel carries NO element (the no-desync mechanism)', () => {
    requestHurl({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, '#fff');
    const h = consumeHurlRequest();
    expect(Object.keys(h).sort()).toEqual(['color', 'dir', 'origin']);
    requestSlam({ x: 0, y: 0, z: 0 }, '#fff');
    const s = consumeSlamRequest();
    expect(Object.keys(s).sort()).toEqual(['center', 'color']);
  });

});
