import { useEffect, useRef, type ComponentProps, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { useIsPresent } from 'framer-motion';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

type ModalProps = ComponentProps<'div'> & { onClose?: () => void; label: string; testId?: string; dismissOnBackdrop?: boolean };

/** A dialog and nothing to see: the look is the caller's. It takes the focus and keeps Tab inside, and gives the focus back as it goes. Esc is
 *  input/InputManager.tsx's. */
export function Modal({ onClose, label, testId, dismissOnBackdrop = true, children, style, onPointerDown, ref, ...props }: ModalProps) {
  const dialog = useRef<HTMLDivElement>(null);
  // A panel stays in the page while it fades. By then it is no surface: the first touch on the world after a close is the world's.
  const present = useIsPresent();
  // Only a press that began on the backdrop closes: a tap that opened this panel ends over it, and so may a drag that began inside the card.
  const onBackdrop = useRef(false);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => before?.focus?.();
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    const root = dialog.current;
    if (e.key !== 'Tab' || !root) return;
    const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)], at = document.activeElement;
    if (!items.length) e.preventDefault();
    else if (e.shiftKey && (at === items[0] || at === root)) { e.preventDefault(); items[items.length - 1].focus(); }
    else if (!e.shiftKey && at === items[items.length - 1]) { e.preventDefault(); items[0].focus(); }
  };
  const onClick = (e: MouseEvent) => {
    const began = onBackdrop.current;
    onBackdrop.current = false;
    if (began && e.target === e.currentTarget) onClose?.();
  };

  return (
    <div
      ref={(node) => { dialog.current = node; if (typeof ref === 'function') ref(node); else if (ref) ref.current = node; }}
      role="dialog"
      aria-modal={present ? 'true' : undefined}
      style={present ? style : { ...style, pointerEvents: 'none' }}
      aria-label={label}
      tabIndex={-1}
      data-testid={testId}
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => { onBackdrop.current = e.target === e.currentTarget; onPointerDown?.(e); }}
      onClick={dismissOnBackdrop ? onClick : undefined}
      onKeyDown={onKeyDown}
      {...props}
    >
      {children}
    </div>
  );
}
