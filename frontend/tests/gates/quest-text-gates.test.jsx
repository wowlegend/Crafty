// @vitest-environment jsdom
// A hunt is shown by its creature's name in the language shown, never by the words a save carried.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, renderHook, act } from '@testing-library/react';
vi.mock('../../src/input/touchDevice', () => ({ isTouchDevice: vi.fn(() => false) }));
import { useQuestSystem } from '../../src/quests/useQuestSystem.js';
import { QuestLog } from '../../src/ui/QuestLog.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { GameMethods } from '../../src/GameMethods';
import { emitMobKill } from '../../src/game/mobKillBus';
import { notificationText } from '../../src/ui/notifications.js';
import { tIn } from '../../src/i18n/i18n.js';
// A hunt names the creature as the player knows it, whatever words its save carries, in the log and in the notice of its end.

const SAVED_HUNT = Object.freeze({ id: 'zombie_slayer', title: 'Zombie Slayer', description: 'Defeat 10 zombies', icon: 'zombie',
  type: 'kill_type', mobType: 'zombie', target: 10, xpReward: 120, tier: 2, progress: 7, completed: false, claimed: false });
const PLAIN = Object.freeze({ id: 'first_blood', title: 'First Blood', description: 'Cut down the first horror at the gate', icon: 'sword',
  type: 'kill', target: 1, xpReward: 30, tier: 1, progress: 0, completed: false, claimed: false });

beforeEach(() => useGameStore.setState({ locale: 'en' }));
afterEach(() => { cleanup(); useGameStore.setState({ locale: 'en' }); });

describe('the quest log', () => {
  const mount = (quests) => render(<QuestLog quests={quests} onClose={() => {}} />);
  it('shows a saved hunt under the creature\'s name, and a plain quest as authored', () => {
    const { container } = mount([PLAIN, SAVED_HUNT]);
    expect(screen.getByText('First Blood'), 'SETUP: the plain quest did not render').toBeTruthy();
    expect(container.textContent, 'SETUP: the hunt\'s progress did not render').toMatch(/7\s*\/\s*10/);
    expect(screen.getByText('Husk Slayer')).toBeTruthy();
    expect(screen.getByText('Defeat 10 Husks')).toBeTruthy();
    expect(container.textContent, 'the saved words leaked onto the screen').not.toMatch(/Zombie Slayer|zombies/);
  });

  it('names all that a quest pays, not its XP alone', () => {
    mount([{ ...PLAIN, id: 'hunter', xpReward: 75, itemReward: { item: 'Iron Sword', count: 1 } }]);
    expect(screen.getByTestId('quest-pays').textContent).toMatch(/^Iron Sword30/);
  });

  it('in zh-CN the hunt reads in Chinese', () => {
    useGameStore.setState({ locale: 'zh-CN' });
    const { container } = mount([SAVED_HUNT]);
    expect(container.textContent, 'SETUP: the hunt\'s progress did not render').toMatch(/7\s*\/\s*10/);
    expect(screen.getByText('击败 10 个尸傀')).toBeTruthy();
    expect(screen.getByText('尸傀杀手')).toBeTruthy();
    expect(container.textContent).not.toMatch(/Husk|Zombie|zombies/);
  });
});

describe('the completion notice', () => {
  it('names the hunt by the creature on screen', () => {
    GameMethods.grantXP = vi.fn();
    GameMethods.spawnLootDrop = vi.fn();
    useGameStore.setState({ questSpine: { index: 3 }, questState: { quests: [{ ...SAVED_HUNT, progress: 9 }], completedQuestIds: [],
      stats: { kills: 9, kills_by_type: { zombie: 9 } }, unlockedAchievements: ['first_step'] } });
    const { result } = renderHook(() => useQuestSystem());
    act(() => emitMobKill('zombie', [0, 0, 0], 'player'));
    const notices = result.current.notifications.map((n) => notificationText(n, (k, v) => tIn('en', k, v)));
    // The feed is topped up on load (quests/journal.ts fillFeed), so the same kill may finish First Blood beside it.
    const done = notices.filter((s) => s.startsWith('Quest Complete'));
    expect(done.length, `SETUP: the kill completed no quest (${JSON.stringify(notices)})`).toBeGreaterThan(0);
    expect(done, 'the hunt\'s completion notice does not name the Husk').toContain('Quest Complete: Husk Slayer!');
    expect(done.join(' '), 'a completion notice used the saved words').not.toMatch(/Zombie/);
  });
});
