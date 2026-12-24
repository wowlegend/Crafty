import { expect, it, vi } from 'vitest';
import { orOpenAgain } from './openAgain.ts';

const aPage = (answers = async () => {}) => {
  const kept = new Map<string, string>(), reload = vi.fn();
  return { reload, page: { reload, answers, session: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } } } };
};
const lost = () => Promise.reject(new Error('lost on the way'));
const settled = async (p: Promise<unknown>) => { let end = 'waits'; p.then(() => { end = 'came'; }, () => { end = 'failed'; }); for (let i = 0; i < 20; i++) await Promise.resolve(); return end; };

it('opens the page again twice, and then says what was lost', async () => {
  const { page, reload } = aPage();
  expect(await settled(orOpenAgain(lost(), page))).toBe('waits');
  expect(await settled(orOpenAgain(lost(), page))).toBe('waits');
  expect(reload).toHaveBeenCalledTimes(2);
  await expect(orOpenAgain(lost(), page)).rejects.toThrow('lost on the way');
  expect(reload).toHaveBeenCalledTimes(2);
});

it('starts counting anew once the world has come', async () => {
  const { page, reload } = aPage();
  void orOpenAgain(lost(), page); void orOpenAgain(lost(), page);
  await expect(orOpenAgain(Promise.resolve('the world'), page)).resolves.toBe('the world');
  expect(await settled(orOpenAgain(lost(), page))).toBe('waits');
  expect(reload).toHaveBeenCalled();
});

it('stays where it is while the line is dead', async () => {
  vi.useFakeTimers();
  let alive = false;
  const { page, reload } = aPage(async () => { if (!alive) throw new Error('no answer'); });
  void orOpenAgain(lost(), page);
  await vi.advanceTimersByTimeAsync(5000);
  expect(reload).not.toHaveBeenCalled();
  alive = true;
  await vi.advanceTimersByTimeAsync(10000);
  expect(reload).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});

it('says what was lost where nothing can be noted', async () => {
  const { page, reload } = aPage();
  await expect(orOpenAgain(lost(), { ...page, session: null })).rejects.toThrow('lost on the way');
  expect(reload).not.toHaveBeenCalled();
});
