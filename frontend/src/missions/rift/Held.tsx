import { BOONS, BOON_IDS, held, type Boons } from './boons.ts';
import { shapesOf } from './icons.ts';

/** The powers held, each by its sign. */
export const Held = ({ boons }: { boons: Boons }) => <>{BOON_IDS.filter((id) => held(boons, id)).map((id) => (
  <span key={id} data-boon={id} className="relative flex items-center rounded-md px-1 py-0.5" style={{ background: 'rgba(18,12,14,0.72)', border: `1px solid ${BOONS[id].color}` }}>
    {shapesOf(id).map((d) => <svg key={d} viewBox="0 0 24 24" width="16" height="16"><path d={d} fill={BOONS[id].color} fillRule="evenodd" /></svg>)}
    {held(boons, id) > 1 && <span className="ml-0.5 text-text text-sm font-bold leading-none num">{held(boons, id)}</span>}
  </span>
))}</>;
