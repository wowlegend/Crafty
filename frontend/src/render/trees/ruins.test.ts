import { describe, expect, it } from 'vitest';
import { growRuin } from './ruins.ts';
import { DRESSES, RUIN_SPAN, isRuin, ruinShape, ruinsHere, type RuinKind } from './ruinsHere.ts';

const kinds = Object.keys(RUIN_SPAN) as RuinKind[];
describe('what grows on the old stones', () => {
  it.each(kinds)('%s: every dress at every level can be drawn, and stands within the space it is looked for in', (kind) => {
    const [tall, wide] = RUIN_SPAN[kind];
    DRESSES.forEach((_, dress) => [0, 1, 2].forEach((level) => {
      const g = growRuin(kind, dress, level), vertices = g.place.length / 5;
      expect(vertices, `${kind}-${dress} at ${level}`).toBeGreaterThan(60);
      expect(vertices, `${kind}-${dress} at ${level}`).toBeLessThan(65536); // its index counts in sixteen bits
      expect(g.height).toBeLessThan(tall * 1.12);
      expect(g.reach).toBeLessThan(wide * 1.12);
    }));
  });
  it('thins from afar, and tells its leaves apart from near', () => {
    const [near, far] = [0, 2].map((level) => growRuin('temple', 0, level).index.length);
    expect(far).toBeLessThan(near / 2);
    const leafless = growRuin('temple', 0, 0, true);
    expect(leafless.twigs!.length).toBeGreaterThan(9 * 1000);
    expect(leafless.index.length).toBeLessThan(near);
  });
  it('is dressed by the land', () => {
    expect(ruinShape('temple', 'snow')).toBe(`temple-${DRESSES.indexOf('crimson')}`);
    expect(ruinShape('eldertree', 'forest')).toBe('eldertree-0');
    expect(isRuin('lair')).toBe(false);
  });
  it('is told of only when it changes', () => {
    const one = () => [{ shape: 'gate-0', kind: 'gate' as const, leaf: '#5E8A3C', x: 1, y: 2, z: 3, yaw: 0, size: 1 }];
    ruinsHere.tell(one());
    const { version } = ruinsHere;
    ruinsHere.tell(one());
    expect(ruinsHere.version).toBe(version);
    ruinsHere.tell([]);
    expect(ruinsHere.version).toBe(version + 1);
  });
});
