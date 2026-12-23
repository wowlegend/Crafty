import { Modal, Icon } from '../primitives/index.js';
import { useT } from '../../i18n/i18n.js';
import { cn } from '../primitives/cn.js';

/** One page of the menu, under the strip of tabs (ui/PanelTabs.jsx). `onBack` draws the way back to the page it was opened
 *  from. A press beside the content does nothing: a page fills the screen, and a near miss must not end it.
 *  @param {{ label: string, testId: string, onClose: () => void, onBack?: () => void, backLabel?: string, className?: string, children?: import('react').ReactNode }} props */
export function MenuPage({ label, testId, onClose, onBack, backLabel, className, children, ...props }) {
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

/** A heading with its hairline.
 *  @param {{ children?: import('react').ReactNode, note?: import('react').ReactNode, className?: string }} props */
export const Heading = ({ children, note, className }) => <h3 className={cn('menu-h', className)}>{children}{note != null && <small>{note}</small>}</h3>;
