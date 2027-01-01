import { expect, it } from 'vitest';
import { wrongs } from '../../scripts/dev/rules.mjs';

it('a page that names a file or a word that is gone is told, and one that has grown too long', () => {
  const paths = ['frontend/src/fishing/friendRod.ts', 'frontend/scripts/dev/land.mjs', 'docs/HANDOVER.md'];
  const page = [
    'Kept: `fishing/friendRod.ts`, `friendRod.ts`, `node scripts/dev/land.mjs go --wait`, `tellsWay(name)`, `npm run draw -- scene.tsx`,',
    '`decisions.d/<date>-review.md`, `world/blocks*.ts`, `/opt/some/where.json`, `broke-main`, `fishing`.',
    'Gone: `fishing/FriendRod.tsx`, `node scripts/dev/lock.mjs take`, `levelsOf`.',
  ].join('\n');
  const told = wrongs([['CLAUDE.md', page]], paths, (w) => w === 'tellsWay', { 'CLAUDE.md': 10_000 });
  expect(told.map((l) => l.split(',')[0])).toEqual([
    'CLAUDE.md names fishing/FriendRod.tsx', 'CLAUDE.md names scripts/dev/lock.mjs', 'CLAUDE.md names levelsOf',
  ]);
  expect(wrongs([['.claude/rules/a.md', 'x'.repeat(6)], ['.claude/rules/b.md', 'y'.repeat(6)]], [], () => true, { '.claude/rules/': 10 }))
    .toEqual([expect.stringContaining('.claude/rules/ holds 12 bytes')]);
});
