// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { GameSystemsProvider, useGameSystems } from '../../src/systems/GameSystems.jsx';
import { Vitals } from '../../src/ui/hud/Vitals.jsx';

/** Render the REAL provider and capture the context object it hands its children. */
function captureContext() {
  let seen = null;
  const Probe = () => { seen = useGameSystems(); return null; };
  render(<GameSystemsProvider><Probe /></GameSystemsProvider>);
  return seen;
}

describe('HUD stat-bar wiring — context-key integrity', () => {
  it('there is NO `hunger` key — the meter left the game (DECISIONS 2026-10-29 item 70), and a key left on the context is a reader waiting for a value', () => {
    // What must be on the context its type asks for; a key that should be gone no type sees.
    const keys = Object.keys(captureContext());
    expect(keys, 'SETUP: the context lists no stat keys, so the absence below would hold of any object').toContain('playerHealth');
    expect(keys).not.toContain('hunger');
  });

  it('there is NO `health` key — the name the HUD once read, whose absence caused the 0/100 bar', () => {
    // The defect was reading a key that does not exist. Pinning its continued absence is what stops the
    // fix being undone by "helpfully" adding an alias that hides the next mis-binding.
    expect(Object.keys(captureContext())).not.toContain('health');
  });

  it('a stat bar given a real value RENDERS it — the thing the player actually saw was 0 at full HP', () => {
    const { container } = render(<Vitals gameSystems={{ playerHealth: 73, maxHealth: 100, mana: 100, maxMana: 100 }} />);
    expect(container.querySelector('[data-testid="stat-health"]').textContent).toBe('73');
  });

});
