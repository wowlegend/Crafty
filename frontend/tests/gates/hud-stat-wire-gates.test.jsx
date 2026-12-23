// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { GameSystemsProvider, useGameSystems, PlayerHealthBar } from '../../src/GameSystems.jsx';

/** Render the REAL provider and capture the context object it hands its children. */
function captureContext() {
  let seen = null;
  const Probe = () => { seen = useGameSystems(); return null; };
  render(<GameSystemsProvider><Probe /></GameSystemsProvider>);
  return seen;
}

describe('HUD stat-bar wiring — context-key integrity', () => {
  it('the provider really hands its children an object (not undefined — else every check below is vacuous)', () => {
    const ctx = captureContext();
    expect(ctx).toBeTruthy();
    // R3a: the denominator. A provider yielding {} would make the key assertions below meaningless.
    expect(Object.keys(ctx).length).toBeGreaterThan(0);
  });

  it('every stat key the HUD needs is present on the context it ACTUALLY provides', () => {
    const ctx = captureContext();
    // No `hunger`: the meter left the game with its bar (DECISIONS 2026-10-29 item 70), and the HUD reads no hunger.
    const REQUIRED = ['playerHealth', 'maxHealth', 'mana', 'maxMana', 'isAlive'];
    expect(REQUIRED.length).toBeGreaterThan(0);
    for (const k of REQUIRED) expect(Object.keys(ctx), k).toContain(k);
  });

  it('there is NO `hunger` key — the meter left the game (DECISIONS 2026-10-29 item 70), and a key left on the context is a reader waiting for a value', () => {
    // The required list above names what must be present and cannot see a key that should be gone; this is the other half.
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
    const { container } = render(<PlayerHealthBar health={73} maxHealth={100} />);
    const text = container.textContent || '';
    expect(text).toMatch(/73/);
    expect(text).not.toMatch(/\b0\s*\/\s*100\b/); // the original symptom, stated as the symptom
  });

});
