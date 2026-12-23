import React from 'react';
import { useGameStore } from '../../store/useGameStore';
import { useT } from '../../i18n/i18n.js';
import { Button } from '../../ui/primitives/index.js';
import { COLOURS, colourHex, nameText, randomName } from '../names.js';
import { setCard, useCoop } from '../session.js';
import '../../theme/friends.css';

/** A player's own colour, as the cut gem that stands for them everywhere. */
export const Gem = ({ colour, className = '' }) => <i aria-hidden className={`gem ${className}`} style={{ '--who': colourHex(colour) }} />;

/** Which name and colour friends will see. The name is drawn from a list, never typed (net/names.js says why). */
export function CardPicker() {
  const t = useT();
  const card = useCoop((s) => s.card);
  const locale = useGameStore((s) => s.locale);
  return (
    <div className="me-card">
      <div className="me-who">
        <Gem colour={card.colour} className="me-gem" />
        <span className="me-name" data-testid="coop-name">{nameText(card.name, locale)}</span>
      </div>
      <div className="me-colours" role="group" aria-label={t('coop.you')}>
        {COLOURS.map((c, i) => (
          <button key={c} type="button" aria-label={`${i + 1}`} aria-pressed={card.colour === i} onClick={() => setCard({ colour: i })}><Gem colour={i} /></button>
        ))}
      </div>
      <Button variant="secondary" onClick={() => setCard({ name: randomName() })} data-testid="coop-shuffle">{t('coop.shuffle')}</Button>
    </div>
  );
}
