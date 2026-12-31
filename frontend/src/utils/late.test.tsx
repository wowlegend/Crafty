// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lazySlot, SLOT_RETRIES, surely } from './late.ts';

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const minutes = async (n: number) => { for (let i = 0; i < n; i++) await pass(60_000); }; // a try's failure is drawn, and its wait begun, as `act` ends

it('a part whose download is lost is asked for until it comes, less often each time, and then no more', async () => {
  const lost = [true, true, true, false], at: number[] = [], t0 = Date.now();
  await surely(async () => { at.push(Date.now() - t0); if (lost.shift()) throw new Error('offline'); }, 1000)();
  await vi.advanceTimersByTimeAsync(600_000);
  expect(at).toEqual([0, 1000, 3000, 7000]);
});

describe('a piece of the scene whose download is lost', () => {
  it('has its stand-in, and what is beside it stays, until a later try brings it, once for all its copies', async () => {
    let loads = 0, grounds = 0;
    const Models = lazySlot(async () => {
      loads += 1;
      if (loads <= 2) throw new Error('offline');
      return { default: ({ name }: { name: string }) => <i data-testid="models">{name}</i> };
    }, <i data-testid="blocks" />);
    const Ground = () => { useEffect(() => { grounds += 1; }, []); return null; };
    render(<><Ground /><Models name="forge" /><Models name="cabin" /></>);
    await pass(0);
    expect(screen.getAllByTestId('blocks')).toHaveLength(2);
    await minutes(3);
    expect(screen.getAllByTestId('models').map((e) => e.textContent)).toEqual(['forge', 'cabin']);
    expect([screen.queryByTestId('blocks'), loads, grounds]).toEqual([null, 3, 1]);
  });

  it('that never comes is given up, though a walk brings new copies: a tab older than the last version asked five times for each', async () => {
    let loads = 0;
    const Meadow = lazySlot(async () => { loads += 1; throw new Error('gone'); });
    const chunks = (n: number) => <>{Array.from({ length: n }, (_, i) => <Meadow key={i} />)}</>;
    const { rerender } = render(chunks(9));
    await pass(0);
    await minutes(10);
    expect(loads).toBe(1 + SLOT_RETRIES);
    for (let s = 1; s <= 60; s++) { rerender(chunks(9 + s)); await pass(10_000); }
    expect(loads - 1 - SLOT_RETRIES, 'in ten minutes of walking').toBeLessThanOrEqual(10);
  });
});
