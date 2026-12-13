// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import { Inventory, MagicSystem, BuildingTools, SettingsPanel } from '../../src/ui/GamePanels.jsx';

/**
 * A PANEL FITS THE SCREEN IT OPENS ON (AUDIT:replica-1101:4-ui-1). Settings is about 1,100 px tall and the app's root
 * clips (App.jsx overflow hidden), so at 1280x800, on an iPad and on a landscape phone Resume Game, Manage Worlds and
 * Credits sat off-screen with nothing to scroll. Each of the four game panels is now a column capped at 90% of the
 * viewport: its header and footer keep their height and its body takes the rest and scrolls. jsdom lays nothing out,
 * so this reads the rendered structure that makes the cap work; tests/e2e/panel-overflow.spec.js clicks Resume Game at
 * 1280x800, 1180x820 and 844x390 in a real browser.
 *
 * Mutation-Proof: via scripts/dev/mutate.sh, each observed RED:
 *   F1 the Settings card uncapped (no max-h) -> "settings"
 *   F2 the Building Tools body without its scroll or its shrink -> "building"
 *   F3 the Inventory body unable to shrink below its 440 px -> "inventory"
 */
afterEach(cleanup);

const noop = () => {};
const PANELS = {
  inventory: () => <Inventory onClose={noop} />,
  magic: () => <MagicSystem onClose={noop} />,
  building: () => <BuildingTools onClose={noop} />,
  settings: () => <SettingsPanel onClose={noop} showStats={false} setShowStats={noop} onOpenWorldManager={noop} onOpenCredits={noop} />,
};
const has = (el, ...names) => names.every((n) => el.classList.contains(n));

describe('each game panel is capped to the viewport and scrolls its body', () => {
  for (const [name, Panel] of Object.entries(PANELS)) {
    it(name, () => {
      const { getByRole } = render(<Panel />);
      const close = getByRole('button', { name: /close/i });
      const header = close.parentElement;
      const card = header.parentElement;
      const [, body, footer] = card.children;
      expect(has(card, 'max-h-[90vh]', 'flex', 'flex-col', 'overflow-hidden'), `${name}: the card is not a capped column: ${card.className}`).toBe(true);
      expect(has(header, 'flex-none') && has(footer, 'flex-none'), `${name}: the header or footer can be squeezed`).toBe(true);
      expect(has(body, 'min-h-0'), `${name}: the body cannot shrink below its content`).toBe(true);
      const scrolls = has(body, 'overflow-y-auto') || [...body.children].every((col) => has(col, 'overflow-y-auto') || has(col, 'overflow-hidden'));
      expect(scrolls, `${name}: the body neither scrolls nor clips each column`).toBe(true);
    });
  }
});
