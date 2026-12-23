// The right thumb's buttons as drawn: they take no press. Whoever reads the fingers lays its areas on FIGHT_PAD's places and says
// here what is so: whether there is a fight, the last element, how far a hold has charged.
import type { CSSProperties, ReactNode } from 'react';
import '../../theme/fightPad.css';
import { Icon } from '../primitives/index.ts';
import type { IconName } from '../primitives/Icon.tsx';
import { ELEMENTS, ELEMENT_LOOK, type ElementId } from '../powers/roster.ts';
import { FIGHT_PAD, FLICK } from './fightPadRules.ts';

export interface FightPadView {
  /** A foe is near or aimed at: the second button is a guard, and not a hand. */
  fight: boolean;
  /** What the second button does outside a fight. */
  use?: 'talk' | 'chest-open' | 'hand' | 'cube';
  element: ElementId;
  open: readonly ElementId[];
  /** The power button is under a thumb: the four elements stand round it, the one asked for lit. */
  picking?: boolean;
  /** A foe on its knees is in reach: the attack finishes it. */
  finish?: boolean;
  /** The fire is full. */
  awaken?: boolean;
  hook?: boolean;
  held?: 'attack' | 'guard' | 'power' | null;
  /** How far the held button has charged, 0 to 1. A caller that charges every frame writes `--charge` on the ring itself. */
  charge?: number;
  /** Mana is short for the element in hand. */
  dry?: boolean;
}

const Round = ({ at, icon, size, kind = '', tone, id, held, children }: { at: CSSProperties; icon: IconName; size: number; kind?: string; tone?: string; id: string; held?: boolean; children?: ReactNode }) => (
  <div className={`fp ${kind}`} data-testid={`pad-${id}`} data-held={held || undefined} style={{ ...at, ...(tone && { '--tone': tone }) } as CSSProperties}><Icon name={icon} size={size} />{children}</div>
);
const Charge = ({ at }: { at: number }) => <span className="fp-charge" data-charge style={{ '--charge': at } as CSSProperties} />;

export function FightPad({ fight, use = 'hand', element, open, picking, finish, awaken, hook, held, charge = 0, dry }: FightPadView) {
  const { icon, tone } = ELEMENT_LOOK[element];
  return (
    <div className="fight-pad" data-fight={fight} data-picking={picking || undefined} aria-hidden>
      <Round id="attack" at={FIGHT_PAD.attack} icon={finish ? 'finisher' : 'sword'} size={52} kind={finish ? 'fp-main fp-finish' : 'fp-main'} held={held === 'attack'}>{held === 'attack' && <Charge at={charge} />}</Round>
      <Round id="guard" at={FIGHT_PAD.guard} icon={fight ? 'shield' : use} size={34} kind={fight ? 'fp-guard' : ''} held={held === 'guard'} />
      <Round id="dodge" at={FIGHT_PAD.dodge} icon="dodge" size={34} />
      <Round id="jump" at={FIGHT_PAD.jump} icon="jump" size={34} />
      {hook && <Round id="hook" at={FIGHT_PAD.hook} icon="hook" size={30} />}
      {awaken && <Round id="awaken" at={FIGHT_PAD.awaken} icon="ember" size={46} kind="fp-awaken" />}
      {picking && (
        <div className="fp-rose" style={FIGHT_PAD.power}>
          {ELEMENTS.map((e) => {
            const [x, y] = FLICK[e], can = open.includes(e);
            return <span key={e} className="fp-petal" data-testid={`pad-petal-${e}`} data-lit={e === element} data-open={can} style={{ '--tone': ELEMENT_LOOK[e].tone, '--x': x, '--y': y } as CSSProperties}><Icon name={can ? ELEMENT_LOOK[e].icon : 'lock'} size={can ? 34 : 22} /></span>;
          })}
        </div>
      )}
      <Round id="power" at={FIGHT_PAD.power} icon={icon} size={40} tone={tone} kind={dry ? 'fp-power fp-dry' : 'fp-power'} held={held === 'power'}>{held === 'power' && <Charge at={charge} />}</Round>
    </div>
  );
}
