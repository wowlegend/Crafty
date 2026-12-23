// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';

// The words that float off a hit are painted on a canvas, so no screen of the interface shows them untranslated.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { DamageNumber } = await import('./combatVfx.jsx');
const { useGameStore } = await import('../store/useGameStore.jsx');

afterEach(() => { useGameStore.setState({ locale: 'en' }); vi.restoreAllMocks(); });

async function painted(locale, props) {
  useGameStore.setState({ locale });
  const words = [];
  const ctx = new Proxy({}, { get: (_, k) => (k === 'fillText' ? (text) => words.push(text) : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ({ addColorStop() {} })), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
  const h = await mountR3F(<DamageNumber id={1} position={[0, 0, 0]} damage={0} onComplete={() => {}} {...props} />);
  await h.unmount();
  return words;
}

describe('the words off a hit', () => {
  it("read in the player's language", async () => {
    const LABELS = [{ isXP: true, damage: 25 }, { isAnvil: true }, { isPerfect: true }];
    const en = [], zh = [];
    for (const p of LABELS) { en.push(...await painted('en', p)); zh.push(...await painted('zh-CN', p)); }
    expect(en).toEqual(['+25 XP', 'Wall slam!', 'Perfect!']);
    expect(zh.length).toBe(LABELS.length);
    for (const w of zh) expect(w, 'English in a Chinese game').not.toMatch(/[A-Za-z]/);
    expect(zh[0]).toContain('25');
  });
});
