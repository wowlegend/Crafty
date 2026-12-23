// What a press of Talk would do from here (input/talk.js actNear): light the Hearth, talk to someone, open a chest, wake a
// shrine, cast a line. On a keyboard it names the key; on a thumb screen it is the button. Nothing shows when a press would do nothing.
import React, { useEffect, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { actNear, talk, talkOpenedPanel } from '../../input/talk.js';
import { setActive } from '../../input/inputState';
import { useT } from '../../i18n/i18n.js';
import { npcName } from '../npcName.js';
import { Icon, Key } from '../primitives/index.js';
import { useHudMode } from '../hudLayout.js';

const LOOK_MS = 200;
const ICON = { kindle: 'ember', talk: 'talk', chest: 'chest-open', hold: 'shrine', fish: 'fish', ship: 'ship', stone: 'skull' };
/** A name that is itself a line of the tables, with what goes in it. */
const named = (t, v) => (typeof v === 'string' ? t(v) : t(v.key, v.vars));

export const ActPrompt = React.memo(() => {
  const t = useT();
  const keys = useHudMode() === 'keys';
  const [near, setNear] = useState(null);
  useEffect(() => {
    const look = () => setNear((was) => {
      const now = actNear(useGameStore.getState());
      return now?.act === was?.act && now?.who === was?.who && now?.line === was?.line && now?.vars?.n === was?.vars?.n ? was : now;
    });
    look();
    const id = setInterval(look, LOOK_MS);
    return () => clearInterval(id);
  }, []);
  if (!near) return null;
  const line = near.line ? t(near.line, near.vars && { ...near.vars, boss: named(t, near.vars.boss) }) : t(`act.${near.act}`, { who: npcName(t, near.role, near.who) });
  const away = near.line === 'ship.word.wheel' ? '' : undefined; // at the wheel the sea ahead is what matters
  if (keys) return <div data-testid="act-prompt" data-act={near.act} data-away={away} className="act halo"><Key>G</Key>{line}</div>;
  // It acts on the click, not the lift: a panel that opened under the finger would take the click that follows the lift.
  return (
    <button type="button" data-touch-btn data-testid="act-prompt" data-act={near.act} data-away={away} className="act cut" onClick={() => { if (talkOpenedPanel(talk(useGameStore.getState()))) setActive(false); }}>
      <Icon name={ICON[near.act] ?? 'talk'} size={24} />{line}
    </button>
  );
});
