// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { useState } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { AnimatePresence, m } from 'framer-motion';
import { MotionProvider } from './ui/MotionProvider.jsx';
import { useGameStore } from './store/useGameStore.jsx';
import { useSimpleExperience, Won } from './systems/SimpleExperienceSystem.jsx';

// The banner as App and HUD wire it: the hook keeps the queue for the life of the page, the HUD that draws it goes away
// whenever a panel opens and comes back when it closes.
let setHud;
function Play() {
  useSimpleExperience();
  const [hud, set] = useState(true);
  setHud = (on) => act(async () => set(on));
  return <AnimatePresence>{hud && <m.div key="hud" exit={{ opacity: 0 }} transition={{ duration: 0.05 }}><Won /></m.div>}</AnimatePresence>;
}
/** The HUD fades before it goes. */
const faded = () => act(async () => { await new Promise((r) => setTimeout(r, 150)); });
const reach = (level) => act(() => { useGameStore.setState({ level }); });

afterEach(() => { cleanup(); useGameStore.setState(useGameStore.getInitialState()); });

describe('the level-up banner and the panels', () => {
  it('plays once: cut short by a panel, it is not there on the way back', async () => {
    render(<MotionProvider><Play /></MotionProvider>);
    reach(2);
    expect(screen.queryByText('Level 2'), 'the banner never came up').not.toBeNull();
    await setHud(false);
    await faded();
    await setHud(true);
    expect(screen.queryByText('Level 2'), 'the banner plays again after the panel').toBeNull();
  });

  it.each([['while a panel is open', true], ['as the HUD fades for one', false]])('a level reached %s is still shown on the way back', async (_, gone) => {
    render(<MotionProvider><Play /></MotionProvider>);
    await setHud(false);
    if (gone) await faded();
    reach(3);
    await faded();
    await setHud(true);
    expect(screen.queryByText('Level 3')).not.toBeNull();
  });
});
