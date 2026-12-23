// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { useGameStore } from '../store/useGameStore';
import { wakeFight } from './giant/brain.ts';
import { MissionCard } from './hud.tsx';

afterEach(() => { cleanup(); useGameStore.setState(useGameStore.getInitialState(), true); });

it('another mission\'s card waits for whoever is in the giant\'s fight, and not for a friend across the land', () => {
  useGameStore.setState({ giantFight: wakeFight(0, 0, 0), missionHere: 'giant', missionCard: { id: 'mission.bell.card.power', at: 1, title: 'mission.bell.title', text: 'mission.bell.heard' } });
  render(<MissionCard />);
  expect(screen.queryByTestId('mission-card')).toBeNull();
  act(() => useGameStore.setState({ missionHere: 'bell' }));
  expect(screen.getByTestId('mission-card')).toBeTruthy();
});
