import { useGameStore } from '../store/useGameStore';
import type { StoryTask } from '../store/gameState.ts';
import type { Say } from '../i18n/names.ts';

/** What the story and the mission in hand ask of the player, in words, for the Journal and the tracker's opened list:
 *  the mission first on its own ground. Their chunks fill the two views
 *  (night/questSpineViews.jsx spineTask, missions/hud.jsx missionTask); before they load there is nothing to list. */
export function useStoryTasks(t: Say): StoryTask[] {
  const spine = useGameStore((s) => s.questSpine);
  const story = useGameStore((s) => s.spineViews)?.task(t, spine);
  useGameStore((s) => s.missions); // its next step moves with its record
  const here = useGameStore((s) => s.missionHere);
  const mission = useGameStore((s) => s.missionViews)?.task(t);
  return (here && mission?.id === here ? [mission, story] : [story, mission]).filter((task) => !!task);
}
