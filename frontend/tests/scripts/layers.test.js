import { expect, it } from 'vitest';
import { goingUp } from '../../scripts/dev/layers.mjs';

it('an import that goes up is told; one that goes down or sideways, a type and a door are not', () => {
  const { up, loose } = goingUp([
    ['game/a.ts', "import { x } from '../ui/HUD.tsx';\nimport {\n  y,\n  type Z,\n} from '../store/hero.ts';"],
    ['game/b.ts', "import type { X } from '../ui/HUD.tsx';\nimport { type Y } from '../ui/HUD.tsx';\nimport { GameMethods } from '../GameMethods.ts';\nimport { c } from '../combat/cone.ts';"],
    ['ui/c.tsx', "export { x } from '../game/a.ts';"],
    ['Loose.ts', ''],
  ]);
  expect(up).toEqual({ 'game > ui': ['game/a.ts asks ui/HUD.tsx'], 'game > store': ['game/a.ts asks store/hero.ts'] });
  expect(loose).toEqual(['Loose.ts']);
});
