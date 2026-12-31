// questSpineViews.tsx: what the village says. The dialogue card a Talk shows, for the story's own beats (questSpineRun.ts) and for
// a villager's story of their own (missions/secrets/tales.ts). It mounts through the boot chunk's slot (ui/HUD.tsx).
import React from 'react';
import { useGameStore } from '../store/useGameStore';
import type { GameState } from '../store/gameState.ts';
import { useT } from '../i18n/i18n.ts';
import { measured, useWords } from '../store/words.ts';
import { PAYS } from './questSpine.ts';
import { BEATS, goalOf } from '../game/road.ts';
import { TALES, type Teller } from '../missions/secrets/tales.ts';

/** The dialogue card. Non-modal: the game keeps its input. How long it stands is store/words.ts's to say. */
export function SpineCard() {
  const t = useT();
  const shown = useGameStore((s) => s.spineCard);
  const whole = useWords((w) => w.says === 'whole');
  // Mara's words are over what became of her shield: a better one stays on the arm, and a night already held needs no fire.
  const worn = useGameStore((s) => s.equipment?.offhand === PAYS.shield.gift);
  const tonight = useGameStore((s) => (goalOf(s) !== 'night' ? null : s.isDay ? 'story.next.dusk' : 'story.next.dawn'));
  if (!whole) return null;
  if (shown?.tale) return <TaleCard card={shown} who={shown.tale} mode={shown.mode} />;
  const beat = shown ? BEATS[shown.index] : null, giver = beat && PAYS[beat].giver;
  if (!beat || beat === 'night' || !giver) return null;
  return (
    <div ref={measured(shown)} data-testid="spine-card" data-spine-beat={beat} className="says halo">
      <div className="says-who">{t(`spine.who.${giver}`)}</div>
      <div className="says-line">{t(`story.${beat}.says`)}</div>
      <div className="says-next">{beat === 'pike' ? t('story.pike.next') : <>
        <div>{t(worn ? 'story.shield.worn' : 'story.shield.bag')}</div>
        {tonight && <div>{t(tonight)}</div>}
      </>}</div>
    </div>
  );
}

/** The same card for a villager's own story (missions/secrets/tales.ts). */
function TaleCard({ card, who, mode }: { card: object; who: Teller; mode: NonNullable<GameState['spineCard']>['mode'] }) {
  const t = useT();
  return (
    <div ref={measured(card)} data-testid="spine-card" data-tale={who} data-spine-mode={mode} className="says halo">
      <div className="says-who">{t(`spine.who.${who}`)}</div>
      <div className="says-line">{t(`tale.${who}.${mode}`)}</div>
      {mode !== 'whole' && mode !== 'dark' && <div className="says-next">{t(mode === 'offer' ? 'tale.begun' : mode === 'wait' ? 'tale.open' : 'tale.paid', { xp: TALES[who].xp, coins: TALES[who].coins })}</div>}
    </div>
  );
}
