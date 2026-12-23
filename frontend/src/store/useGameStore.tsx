// useGameStore.tsx: the one store. Each subject is a file of its own beside this one, with what it holds, what may be done to it and their
// types; here they are put together, so any of them reads and writes the others by `get` and `set`. A new field goes in its subject's file.
import { create, type StoreApi } from 'zustand';
import type { GameState, GameStore, GetState, SetState, Written } from './gameState.ts';
import { bag } from './bag.ts';
import { body } from './body.ts';
import { dragon } from './dragon.ts';
import { feel } from './feel.ts';
import { friends } from './friends.ts';
import { ground } from './ground.ts';
import { hero } from './hero.ts';
import { missions } from './missions.ts';
import { mobs } from './mobs.ts';
import { night } from './night.ts';
import { panels } from './panels.ts';
import { picture } from './picture.ts';
import { powers } from './powers.ts';
import { save } from './save.ts';
import { settings } from './settings.ts';
import { story } from './story.ts';
import { travel } from './travel.ts';

/** The store as a page starts with it. gameState.ts reads the types off it. */
export const firstState = (set: SetState, get: GetState, store: StoreApi<GameState>) => ({
  ...save(set, get, store),
  ...settings(set, get),
  ...panels(set),
  ...picture(set),
  ...feel(set, get),
  ...hero(set, get),
  ...body(set),
  ...powers(set, get),
  ...bag(set, get),
  ...ground(set, get),
  ...night(set, get),
  ...story(set),
  ...missions(set),
  ...dragon(set),
  ...mobs(set),
  ...travel(),
  ...friends(),
} satisfies Written);

export const useGameStore: GameStore = create<GameState>(firstState);
