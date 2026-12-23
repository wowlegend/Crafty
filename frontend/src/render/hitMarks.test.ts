// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.jsx';

const said: string[] = [];
beforeEach(() => {
  said.length = 0;
  const ctx = new Proxy({}, { set: () => true, get: (_, k) => (k === 'fillText' ? (w: string) => said.push(w) : k === 'measureText' ? (w: string) => ({ width: w.length * 30 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ({})) });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
});
afterEach(() => { useGameStore.setState({ locale: 'en' }); vi.restoreAllMocks(); vi.resetModules(); });
const load = () => import('./hitMarks.ts');
const words = () => said.filter((w) => !/^[0-9+!]$/.test(w));

describe('what a blow leaves in the air', () => {
  it('reads in the player\'s language', async () => {
    const { showWord } = await load(), { t } = await import('../i18n/i18n.js');
    const all = () => { showWord('xp', [0, 0, 0], 25); showWord('wall', [0, 0, 0]); showWord('perfect', [0, 0, 0]); showWord('counter', [0, 0, 0]); };
    all();
    expect(words()).toHaveLength(4);
    expect(words().join()).toContain('Perfect');
    said.length = 0;
    (await import('../store/useGameStore.jsx')).useGameStore.setState({ locale: 'zh-CN' });
    all();
    expect(t('combat.perfectDodge')).toMatch(/[\u4e00-\u9fff]/);
    expect(words()).toHaveLength(4);
    for (const w of words()) expect(w, 'English in a Chinese game').not.toMatch(/[A-Za-z]/);
  });

  it('is one draw however many there are, and goes after a second', async () => {
    const { makeHitMarks, showNumber, showRing, marks } = await load(), drawn = makeHitMarks(), eye = new THREE.PerspectiveCamera();
    for (let i = 0; i < 90; i++) { showNumber(120, [i, 0, 0], { of: i }); showRing([i, 0, 0], 'physical', false); }
    drawn.step(0.05, eye);
    expect(marks.length).toBe(48);
    expect(drawn.mesh.visible).toBe(true);
    expect(drawn.mesh.geometry.drawRange.count).toBe(24 * 6 * 3 + 24 * 6); // three figures a number, one quad a ring
    drawn.step(0.4, eye);
    expect(drawn.mesh.geometry.drawRange.count).toBe(24 * 6 * 3); // the rings are done
    drawn.step(0.6, eye);
    expect(marks.length).toBe(0);
    drawn.step(0.1, eye);
    expect(drawn.mesh.visible).toBe(false);
  });

  it('blows on one body in one moment are one number, and later ones their own', async () => {
    const { makeHitMarks, showNumber, marks } = await load(), drawn = makeHitMarks(), eye = new THREE.PerspectiveCamera(), husk = {};
    showNumber(40, [0, 0, 0], { of: husk });
    showNumber(12, [0, 0, 0], { of: husk, type: 'lightning' });
    showNumber(7, [0, 0, 0], { of: {} });
    expect(marks.map((m) => [m.amount, m.ink])).toEqual([[52, 'plain'], [7, 'plain']]);
    drawn.step(0.2, eye);
    showNumber(30, [0, 0, 0], { of: husk });
    expect(marks.map((m) => m.amount)).toEqual([52, 7, 30]);
  });
});
