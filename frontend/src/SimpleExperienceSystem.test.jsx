// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { useState } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MotionProvider } from './ui/MotionProvider.jsx';
import { useGameStore } from './store/useGameStore.jsx';
import { useSimpleExperience, SimpleLevelUpEffect } from './systems/SimpleExperienceSystem.jsx';

// The banner as App and HUD wire it: the hook keeps the queue for the life of the page, the HUD that draws it goes away
// whenever a panel opens and comes back when it closes.
let setHud;
function Play() {
  const xp = useSimpleExperience();
  const [hud, set] = useState(true);
  setHud = (on) => act(() => set(on));
  return hud && <SimpleLevelUpEffect levelUpEffects={xp.levelUpEffects}
    onEffectComplete={(id) => xp.setLevelUpEffects((prev) => prev.filter((e) => e.id !== id))} />;
}
const reach = (level) => act(() => { useGameStore.setState({ level }); });

afterEach(() => { cleanup(); useGameStore.setState(useGameStore.getInitialState()); });

describe('the level-up banner and the panels', () => {
  it('plays once: cut short by a panel, it is not there on the way back', () => {
    render(<MotionProvider><Play /></MotionProvider>);
    reach(2);
    expect(screen.queryByText('Level 2'), 'the banner never came up').not.toBeNull();
    setHud(false);
    setHud(true);
    expect(screen.queryByText('Level 2'), 'the banner plays again after the panel').toBeNull();
  });

  it('a level reached while a panel is open is still shown on the way back', () => {
    render(<MotionProvider><Play /></MotionProvider>);
    setHud(false);
    reach(3);
    setHud(true);
    expect(screen.queryByText('Level 3')).not.toBeNull();
  });
});
