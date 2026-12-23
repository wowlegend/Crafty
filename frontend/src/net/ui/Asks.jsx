import { Button, Icon, Key } from '../../ui/primitives/index.js';
import { Gem } from './CardPicker.jsx';

/** Someone asks something of this player: who, what, and the two answers, by key or by thumb. */
export function Asks({ testId, colour, icon, line, about, yes, no, onYes, onNo, keys }) {
  return (
    <div className="asks" role="alertdialog" aria-label={line} data-testid={testId}>
      <div className="asks-who halo">{icon ? <Icon name={icon} size={28} /> : <Gem colour={colour} />}{line}</div>
      {about && <small>{about}</small>}
      <div className="asks-do">
        <Button onClick={onYes}>{keys && <Key>O</Key>}{yes}</Button>
        <Button variant="secondary" onClick={onNo}>{keys && <Key>P</Key>}{no}</Button>
      </div>
    </div>
  );
}
