// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import { HUB_NPCS, makeNpcEntity } from '../../src/world/npcSpawn.js';
import { ecs } from '../../src/ecs/world.js';
import { talkToNearest } from '../../src/input/talk.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { on, emit as busEmit, EVENTS } from '../../src/game/eventBus.js';
import { emitMobKill } from '../../src/game/mobKillBus.js';
import { buildSaveData, PERSISTED_KEYS } from '../../src/game/saveSchema.js';
import { makeQuestSpine, OFFER_TAKE_MS } from '../../src/night/questSpineRun.js';
import { SPINE_VIEWS } from '../../src/night/questSpineViews.jsx';
import { BEATS } from '../../src/night/questSpine.js';
import { NIGHT_STRINGS, mergeStrings } from '../../src/night/nightStrings.js';
import { QuestTracker } from '../../src/QuestSystem.jsx';
import { QuestLog } from '../../src/ui/QuestLog.jsx';

/**
 * THE QUEST SPINE IN THE GAME (W3-B; plans/2026-10-28-crafty-brief-quest-spine.md). The Hearth's people tell the story
 * through the talk verb (input/talk.js, G and the touch tray's Talk): the giver of the beat the story stands at offers
 * it on a dialogue card, a second Talk takes it on, the game's own events meet it, and a Talk hands it in. A villager whose
 * beat it is not does their own thing. The record saves in questState.spine and comes back on a load.
 *
 * Driven here: the real store, the real talk router over villagers in the ECS, the real event bus, and the spine's run
 * (night/questSpineRun.js) as night/night.js installs it. Mutation-Proof receipts are in the commit.
 *
 * NOT CHECKED HERE: a real G press in the running game (tests/e2e/quest-spine.spec.js).
 */

mergeStrings(NIGHT_STRINGS);
let clock = 0;
let spine;
let offStore;

const talkTo = (role) => {
  for (const e of [...ecs.entities]) ecs.remove(e);
  const n = HUB_NPCS.find((x) => x.role === role);
  const e = ecs.add(makeNpcEntity(n, `npc-${role}`, 20));
  useGameStore.setState({ gameCamera: { position: { x: e.position.x + 1, y: 21.6, z: e.position.z } } });
  const out = talkToNearest(useGameStore.getState());
  useGameStore.setState({ showForge: false, showTradingInterface: false });
  return out;
};
const record = () => useGameStore.getState().questSpine;
const cardMode = () => useGameStore.getState().spineCard?.mode ?? null;

beforeEach(() => {
  useGameStore.setState(useGameStore.getInitialState(), true);
  useGameStore.setState({ addNotification: vi.fn(), grantXP: vi.fn(), isDay: true, lastHurtAt: -1e9 });
  clock = 1000;
  spine = makeQuestSpine({ getState: useGameStore.getState, setState: useGameStore.setState, on, events: EVENTS, now: () => clock });
  useGameStore.setState({ spineTalk: spine.talk });
  offStore = useGameStore.subscribe(spine.onStore);
});
afterEach(() => {
  spine.stop();
  offStore();
  for (const e of [...ecs.entities]) ecs.remove(e);
  cleanup();
});

describe('Pike gives the gate, and the story moves on through the talk verb', () => {
  it('offer, take, a hostile slain, hand in: the gate is done and Mara is next', () => {
    expect(record()).toEqual({ index: 0, accepted: false, done: false });
    expect(talkTo('guide')).toBe('spine');
    expect(cardMode()).toBe('offer');
    expect(record().accepted, 'one Talk took the beat unseen').toBe(false);
    clock += 2000;
    expect(talkTo('guide')).toBe('spine');
    expect(cardMode()).toBe('taken');
    expect(record()).toEqual({ index: 0, accepted: true, done: false });
    expect(talkTo('guide'), 'an open beat answers Pike\'s Talk with its reminder').toBe('spine');
    expect(cardMode()).toBe('wait');
    emitMobKill('pig', [0, 0, 0], 'player');
    emitMobKill('zombie', [0, 0, 0], 'ally');
    expect(record().done, 'a boar or an ally\'s kill met the gate').toBe(false);
    emitMobKill('zombie', [0, 0, 0], 'player');
    expect(record().done).toBe(true);
    expect(useGameStore.getState().addNotification).toHaveBeenCalledWith('spine.met', 'quest', { vars: { who: { key: 'spine.who.guide' } } });
    expect(talkTo('guide')).toBe('spine');
    expect(cardMode()).toBe('done');
    expect(record()).toEqual({ index: 1, accepted: false, done: false });
    expect(useGameStore.getState().grantXP).toHaveBeenCalledWith(40, 'Quest');
    expect(useGameStore.getState().coins).toBe(10);
  });
  it('an offer read long ago is offered again, not taken', () => {
    talkTo('guide');
    clock += OFFER_TAKE_MS + 1;
    talkTo('guide');
    expect(cardMode()).toBe('offer');
    expect(record().accepted).toBe(false);
  });
});

describe('at the Forge beat', () => {
  beforeEach(() => { useGameStore.setState({ questSpine: { index: 1, accepted: false, done: false } }); });
  it('Mara offers it, Bram only trades (the control), and once taken Mara\'s Talk opens the Forge with the reminder', () => {
    expect(talkTo('merchant')).toBe('trade');
    expect(cardMode()).toBeNull();
    expect(talkTo('smith')).toBe('spine');
    clock += 1000;
    expect(talkTo('smith')).toBe('spine');
    expect(record().accepted).toBe(true);
    expect(talkTo('smith')).toBe('forge');
    expect(cardMode()).toBe('wait');
  });
  it('a purchase that goes through meets it; one that does not, does not', () => {
    useGameStore.setState({ questSpine: { index: 1, accepted: true, done: false } });
    const offer = { id: 'goods:cobblestone' };
    useGameStore.setState({ inventory: { ...useGameStore.getState().inventory, blocks: { stone: 3 } } });
    expect(useGameStore.getState().buyForgeOffer(offer).ok, 'SETUP: 3 stone paid for 4').toBe(false);
    expect(record().done, 'a refused purchase met the beat').toBe(false);
    useGameStore.setState({ inventory: { ...useGameStore.getState().inventory, blocks: { stone: 4 } } });
    expect(useGameStore.getState().buyForgeOffer(offer).ok).toBe(true);
    expect(record().done).toBe(true);
  });
});

describe('the beats that stand on the world', () => {
  it('Pike\'s shrine beat, taken with no shrine lit, is met when one is lit', () => {
    useGameStore.setState({ questSpine: { index: 3, accepted: false, done: false } });
    talkTo('guide');
    clock += 1000;
    talkTo('guide');
    expect(record()).toEqual({ index: 3, accepted: true, done: false });
    act(() => useGameStore.getState().lightShrine('4_5'));
    expect(record().done).toBe(true);
  });
  it('the siege beat is met at dawn; the captain beat when the siege breaks', () => {
    useGameStore.setState({ questSpine: { index: 2, accepted: true, done: false } });
    busEmit(EVENTS.siegeBroken, 1, 7);
    expect(record().done, 'a broken siege met the dawn beat').toBe(false);
    busEmit(EVENTS.dawn, 1, 0);
    expect(record().done).toBe(true);
    useGameStore.setState({ questSpine: { index: 4, accepted: true, done: false } });
    busEmit(EVENTS.dawn, 2, 0);
    expect(record().done).toBe(false);
    busEmit(EVENTS.siegeBroken, 2, 9);
    expect(record().done).toBe(true);
  });
});

describe('the save', () => {
  it('writes the record in questState.spine, autosaves on it, and a load brings it back made safe', () => {
    useGameStore.setState({ questSpine: { index: 2, accepted: true, done: false } });
    expect(PERSISTED_KEYS).toContain('questSpine');
    const saved = buildSaveData(useGameStore.getState(), { position: { x: 0, y: 20, z: 0 } });
    expect(saved.questState.spine).toEqual({ index: 2, accepted: true, done: false });
    useGameStore.setState({ questSpine: { index: 0, accepted: false, done: false } });
    act(() => useGameStore.getState().loadWorldData(saved));
    expect(record()).toEqual({ index: 2, accepted: true, done: false });
    const junk = { ...saved, questState: { ...saved.questState, spine: { index: 99 }, completedQuestIds: ['first_blood'] } };
    act(() => useGameStore.getState().loadWorldData(junk));
    expect(record(), 'a junk record from a load stood, or the claimed first_blood was not read').toEqual({ index: 1, accepted: false, done: false });
  });
});

describe('on screen', () => {
  it('the card shows Pike\'s offer and the way to take it; the tracker leads with the beat', () => {
    useGameStore.setState({ spineViews: SPINE_VIEWS });
    talkTo('guide');
    render(<><SPINE_VIEWS.Card /><QuestTracker quests={[]} /></>);
    const card = screen.getByTestId('spine-card');
    expect(card.textContent).toContain('Old Pike the Warden');
    expect(card.textContent).toContain('Cut one down');
    expect(card.textContent).toContain('Talk (G) again to take it on.');
    expect(screen.getByTestId('spine-objective').textContent).toBe('The first horror · talk to Old Pike the Warden');
  });

  it('the Journal and the tracker\'s opened list say the whole of what the story asks, and the mission in hand; told, only the counters', () => {
    const quests = [{ id: 'miner', title: 'Miner', description: 'Break 30 blocks', type: 'block_break', target: 30, progress: 4 }];
    const mission = { id: 'bell', title: 'The Sunken Bell', next: 'Dig down to the hall' };
    useGameStore.setState({ spineViews: SPINE_VIEWS, questSpine: { index: 3, accepted: true, done: false }, missionViews: { open: () => false, task: () => mission } });
    const { unmount } = render(<><QuestLog quests={quests} onClose={() => {}} /><QuestTracker quests={quests} /></>);
    fireEvent.click(screen.getByTestId('quest-tracker-line'));
    for (const list of [screen.getByTestId('quest-log-panel'), screen.getByTestId('quest-tracker-list')]) {
      const words = list.textContent;
      for (const w of ['Light the first shrine', 'hold the light at a frontier shrine', mission.title, mission.next, 'Miner']) expect(words, w).toContain(w);
      expect(words.indexOf('Light the first shrine'), 'the story does not come first').toBeLessThan(words.indexOf('Miner'));
    }
    expect(screen.getByTestId('journal-task-shrine').textContent, 'what Pike said').toContain('Every shrine we relight weakens the Blight Heart');
    unmount();

    useGameStore.setState({ questSpine: { index: BEATS.length, accepted: false, done: false }, missionViews: { open: () => false, task: () => null } });
    render(<QuestLog quests={quests} onClose={() => {}} />);
    expect(screen.queryAllByTestId(/^journal-task-/)).toEqual([]);
    expect(screen.getByTestId('quest-log-panel').textContent).toContain('Miner');
  });
});
