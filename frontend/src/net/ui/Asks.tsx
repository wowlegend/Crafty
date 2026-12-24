import { Button, Icon, Key } from '../../ui/primitives/index.ts';
import type { IconName } from '../../ui/primitives/Icon.tsx';
import { Gem } from './CardPicker.tsx';

/** Someone asks something of this player: who, what, and the two answers, by key or by thumb. */
export function Asks({ testId, colour, icon, line, about, yes, no, onYes, onNo, keys }: {
  testId: string; line: string; about?: string; yes: string; no: string; onYes: () => void; onNo: () => void;
  /** With a keyboard: which key each answer is. */
  keys: boolean;
} & ({ icon: IconName; colour?: undefined } | { icon?: undefined; colour: number })) {
  return (
    <div className="asks" role="alertdialog" aria-label={line} data-testid={testId}>
      <div className="asks-who halo">{icon ? <Icon name={icon} size={28} /> : <Gem colour={colour} />}{line}</div>
      {about && <small>{about}</small>}
      <div className="asks-do">
        <Button onClick={onYes}>{keys && <Key>O</Key>}{yes}</Button>
        <Button variant="secondary" onClick={onNo}>{keys && <Key pad="up">P</Key>}{no}</Button>
      </div>
    </div>
  );
}
