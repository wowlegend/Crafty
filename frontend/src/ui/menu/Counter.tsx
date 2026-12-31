import type { ReactNode } from 'react';
import { Icon, Modal, Coin } from '../primitives/index.ts';
import type { IconName } from '../primitives/Icon.tsx';
import { ItemIcon } from '../panels/itemUi.tsx';
import { useT } from '../../i18n/i18n.ts';
import { cn } from '../primitives/cn.ts';
import { itemName } from './names.ts';

/** The last thing that happened, in words; `n` counts them, so the same words twice are said twice. */
export interface Said { n: number; ok: boolean; text: string }
/** One thing a price takes: an item, a block, or `coins`. */
interface Price { item: string; need: number; have: number }

/** A counter: two sides over the darkened world, whoever stands behind it named along the top. The Forge, a trade and a
 *  chest are each one. `coins` draws the purse; `said` is the last thing that happened, in words. */
export function Counter({ label, testId, icon, title, who, coins, coinsTestId, said, saidTestId, closeTestId, onClose, className, children }: {
  label: string; testId?: string; icon: IconName; title: ReactNode; who?: ReactNode; coins?: number; coinsTestId?: string;
  said?: Said | null; saidTestId?: string; closeTestId?: string; onClose: () => void; className?: string; children?: ReactNode;
}) {
  const t = useT();
  return (
    <Modal label={label} testId={testId} onClose={onClose} dismissOnBackdrop={false} className="counter-frame">
      <header className="counter-head">
        <span className="counter-sign"><Icon name={icon} size={30} /></span>
        <div className="min-w-0"><h2>{title}</h2>{who && <p>{who}</p>}</div>
        {coins != null && <span className="coins" aria-label={t('gear.coins', { n: coins })}><Coin size={28} /><span data-testid={coinsTestId}>{coins}</span></span>}
        <button type="button" className="counter-close" aria-label={t('ui.close')} data-testid={closeTestId} onClick={onClose}><Icon name="close" size={20} /></button>
      </header>
      <div className={cn('counter-body', className)}>{children}</div>
      <p className={cn('counter-said', said && (said.ok ? 'text-success' : 'text-danger'))} role="status" key={said?.n}>
        {said && <><Icon name={said.ok ? 'check' : 'warning'} size={18} /><span data-testid={saidTestId}>{said.text}</span></>}
      </p>
    </Modal>
  );
}

/** One thing a price takes, beside how many the player holds: `held / needed`, red while it is short, and then where more of it is to be had. */
export function PricePart({ item, need, have, where, testId }: Price & { where?: string; testId?: string }) {
  const t = useT();
  const short = have < need;
  return (
    <div className="price" data-testid={testId} data-short={short ? 'true' : 'false'}>
      {item === 'coins' ? <Coin size={30} /> : <ItemIcon itemName={item} size={30} />}
      <span>{item === 'coins' ? t('forge.coins') : itemName(t, item)}</span>
      <b className={short ? 'text-danger' : 'text-text'}>{have}<i> / {need}</i></b>
      <Icon name={short ? 'close' : 'check'} size={14} className={short ? 'text-danger' : 'text-success'} />
      {short && where && <small>{where}</small>}
    </div>
  );
}

/** The same part as a chip in a list, for comparing prices down a column. */
export function PriceChip({ item, need, have }: Price) {
  return (
    <span className={cn('chip', have < need && 'text-danger')}>
      {item === 'coins' ? <Coin size={18} /> : <ItemIcon itemName={item} size={18} />}{need}
    </span>
  );
}
