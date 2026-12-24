import { describe, expect, it } from 'vitest';
import { DataTexture, DataUtils, HalfFloatType, RGBAFormat } from 'three';
import { PANES, gathers, wayOf } from '../../src/render/ahead/gather.ts';
import { panesOf } from '../../src/render/mirrors.ts';

const WIDE = PANES.reduce((a, n) => a + n + 2, 0);
/** What each pane shows straight up and straight down of a sky of `light(up)`. */
const gathered = gathers();
function seen(light: (up: number) => number, by: typeof gathered | null = gathered) {
  const data = new Uint16Array(64 * 32 * 4), out = new Uint16Array(WIDE * (PANES[0] + 2) * 4);
  for (let i = 0; i < data.length; i++) data[i] = DataUtils.toHalfFloat(light(Math.sin((Math.floor(i / 256) + 0.5) / 32 * Math.PI - Math.PI / 2)));
  panesOf(new DataTexture(data, 64, 32, RGBAFormat, HalfFloatType) as never, out, by);
  let from = 0;
  return PANES.map((n) => {
    const at = (x: number, y: number) => DataUtils.fromHalfFloat(out[(y * WIDE + from + x) * 4]!), got = { up: at(n / 2, n / 2), down: at(1, 1) };
    from += n + 2;
    return got;
  });
}

describe('what metal mirrors', () => {
  it('is the whole of what can be seen, and goes on over the edge of its square', () => {
    expect(wayOf(0, 0)).toEqual([0, 1, 0]);
    expect(wayOf(1, 1)[1]).toBeCloseTo(-1);
    const [inside, over] = [wayOf(0.97, 0.4), wayOf(1.03, -0.4)];
    inside.forEach((v, i) => { expect(over[i]).toBeCloseTo(v, 5); });
  });
  it('is near enough before the page knows what a blurred dot gathers', () => {
    for (const { up, down } of seen(() => 0.7, null)) { expect(up).toBeCloseTo(0.7, 2); expect(down).toBeCloseTo(0.7, 2); }
    const [now, then] = [seen((up) => (1 + up) / 2, null), seen((up) => (1 + up) / 2)];
    now.forEach(({ up, down }, i) => { expect(Math.abs(up - then[i]!.up)).toBeLessThan(0.16); expect(Math.abs(down - then[i]!.down)).toBeLessThan(0.16); });
  });
  it('is as bright as the sky at every roughness, and the blurrier the rougher', () => {
    for (const { up, down } of seen(() => 0.7)) { expect(up).toBeCloseTo(0.7, 2); expect(down).toBeCloseTo(0.7, 2); }
    const half = seen((up) => (1 + up) / 2).map(({ up, down }) => up - down);
    expect(half[0]).toBeCloseTo(1, 1);
    half.slice(1).forEach((d, i) => { expect(d).toBeLessThanOrEqual(half[i]! + 1e-3); });
    expect(half.at(-1)).toBeCloseTo(2 / 3, 1); // chalk: a half sphere's mean, by the cosine
  });
});
