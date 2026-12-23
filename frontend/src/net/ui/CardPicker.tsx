import React from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.ts';
import { Button } from '../../ui/primitives/index.ts';
import { COLOURS, nameText, randomName } from '../names.ts';
import { setCard, useCoop } from '../session.ts';

/** Which name and colour friends will see. The name is drawn from a list, never typed (net/names.js says why). */
export function CardPicker() {
  const t = useT();
  const card = useCoop((s) => s.card);
  const locale = useGameStore((s) => s.locale);
  return (
    <div className="flex flex-col gap-3">
      <div className="text-sm text-text-muted">{t('coop.you')}</div>
      <div className="flex items-center gap-3">
        <span className="h-6 w-6 rotate-45 border-2 border-ink" style={{ background: COLOURS[card.colour] }} />
        <span className="font-display text-xl text-text" data-testid="coop-name">{nameText(card.name, locale)}</span>
        <Button variant="secondary" size="sm" onClick={() => setCard({ name: randomName() })} data-testid="coop-shuffle">{t('coop.shuffle')}</Button>
      </div>
      <div className="flex gap-2">
        {COLOURS.map((c, i) => (
          <button key={c} type="button" aria-label={`${i + 1}`} aria-pressed={card.colour === i} onClick={() => setCard({ colour: i })}
            className={`h-10 w-10 rounded-sm border-[3px] ${card.colour === i ? 'border-accent-raise' : 'border-ink'}`} style={{ background: c }} />
        ))}
      </div>
    </div>
  );
}
