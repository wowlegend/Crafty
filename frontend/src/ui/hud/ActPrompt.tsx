// What a press of Talk would do from here (input/talk.js actNear): light the Hearth, talk to someone, open a chest, wake a
// shrine, cast a line. On a keyboard it names the key; on a thumb screen it is the button. Nothing shows when a press would do nothing.
import React, { useEffect, useState } from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { actNear, talk, talkOpenedPanel } from '../../input/talk.js';
import { setActive } from '../../input/inputState.ts';
import { onTap } from '../../input/touchTap.ts';
import { useT, type Line, type Say, type Vars } from '../../i18n/i18n.ts';
import type { IconName } from '../primitives/Icon.tsx';
import { npcName } from '../npcName.ts';
import { Icon, Key } from '../primitives/index.ts';
import { useHudMode } from '../hudLayout.ts';

const LOOK_MS = 200;
const ICON: Readonly<Record<string, IconName | undefined>> = { kindle: 'ember', talk: 'talk', chest: 'chest-open', hold: 'shrine', fish: 'fish', ship: 'ship', stone: 'skull', hoard: 'chest-open', dig: 'pickaxe', whistle: 'ship' };
type Named = Line | { key: Line; vars?: Vars };
/** What a press would do: `line` says it, but for what every place offers, which `act.<act>` says. */
interface Near { act: string; line?: Line; vars?: { boss: Named; n: number }; role?: string; who?: string }
/** A name that is itself a line of the tables, with what goes in it. */
const named = (t: Say, v: Named) => (typeof v === 'string' ? t(v) : t(v.key, v.vars));

export const ActPrompt = React.memo(() => {
  const t = useT();
  const keys = useHudMode() === 'keys';
  const said = useGameStore((s) => s.spineCard);
  const [near, setNear] = useState<Near | null>(null);
  useEffect(() => {
    const look = () => setNear((was) => {
      const now = actNear(useGameStore.getState()) as Near | null;
      return now?.act === was?.act && now?.who === was?.who && now?.line === was?.line && now?.vars?.n === was?.vars?.n ? was : now;
    });
    look();
    const id = setInterval(look, LOOK_MS);
    return () => clearInterval(id);
  }, []);
  if (!near) return null;
  // Someone is speaking: their words lie where this would, and ask for the press themselves where one is wanted. G still talks under them,
  // but a thumb has only this button, and without it the forge and the shop stayed shut for as long as the words were up.
  if (said && near.act === 'talk' && keys) return null;
  const line = near.line ? t(near.line, near.vars && { ...near.vars, boss: named(t, near.vars.boss) }) : t(`act.${near.act}` as Line, { who: npcName(t, near.role, near.who) });
  const away = near.line === 'ship.word.wheel' ? '' : undefined; // at the wheel the sea ahead is what matters
  if (keys) return <div data-testid="act-prompt" data-act={near.act} data-away={away} className="act halo"><Key>G</Key>{line}</div>;
  return (
    <button type="button" data-touch-btn data-testid="act-prompt" data-act={near.act} data-away={away} className="act cut" {...onTap(() => { if (talkOpenedPanel(talk(useGameStore.getState()))) setActive(false); })}>
      <Icon name={ICON[near.act] ?? 'talk'} size={24} />{line}
    </button>
  );
});
