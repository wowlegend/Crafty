// InPlay.tsx: what a game has that its title does without: the bars over the world, and who keeps the hero, the quests and the chests. It comes beside
// the world (lazyScene.ts), so that the title's first word waits for none of it.
import DragonKeeper from '../dragon/Keeper.tsx';
import { useDragonFight } from '../dragon/watch.ts';
import { useTreasureChests } from '../drops/useTreasureChests.ts';
import { HeroUpkeep } from '../systems/SimpleExperienceSystem.tsx';
import { Later } from '../utils/late.ts';
import { HUD } from './HUD.tsx';
import { MotionProvider } from './MotionProvider.tsx';
import './primitives/moreGlyphs.ts';

export { QuestKeeper } from '../quests/useQuestSystem.ts';

export function InPlay(props: { isPointerLocked: boolean; isWorldBuilt: boolean }) {
  const treasureChests = useTreasureChests(), bossSystem = useDragonFight();
  return <MotionProvider>
    <HeroUpkeep />
    <HUD {...props} treasureChests={treasureChests} bossSystem={bossSystem} />
    <Later soon><DragonKeeper /></Later>
  </MotionProvider>;
}
