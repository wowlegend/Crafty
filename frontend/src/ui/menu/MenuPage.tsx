import type { ComponentProps, ReactNode } from 'react';
import { Modal, Icon } from '../primitives/index.ts';
import { useT } from '../../i18n/i18n.ts';
import { cn } from '../primitives/cn.ts';

type PageProps = Omit<ComponentProps<typeof Modal>, 'className'> & { onBack?: (() => void) | undefined; backLabel?: string; className?: string };
/** One page of the menu, under the strip of tabs (ui/PanelTabs.jsx). `onBack` draws the way back to the page it was opened
 *  from. A press beside the content does nothing: a page fills the screen, and a near miss must not end it. */
export function MenuPage({ label, testId, onClose, onBack, backLabel, className, children, ...props }: PageProps) {
  const t = useT();
  return (
    <Modal label={label} testId={testId} onClose={onClose} dismissOnBackdrop={false} className="menu-page" {...props}>
      <div className={cn('menu-col', className)}>
        {onBack && <button type="button" className="menu-back" onClick={onBack} data-testid="menu-back"><Icon name="chevron" size={16} />{backLabel ?? t('ui.settings')}</button>}
        {children}
      </div>
    </Modal>
  );
}

/** A heading with its hairline. */
export const Heading = ({ children, note, className }: { children: ReactNode; note?: ReactNode; className?: string }) => <h3 className={cn('menu-h', className)}>{children}{note != null && <small>{note}</small>}</h3>;
