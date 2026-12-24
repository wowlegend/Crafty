// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AnimatePresence, m } from 'framer-motion';
import { afterEach, expect, it, vi } from 'vitest';
import { ownsTouch } from '../../input/touchOwnership.ts';
import { MotionProvider } from '../MotionProvider.tsx';
import { Modal } from './Modal.tsx';

afterEach(cleanup);

it('closes for a press that began on the backdrop and ended there, and for no other', () => {
  const onClose = vi.fn();
  const { rerender } = render(<Modal label="Settings" onClose={onClose}><span>a card</span></Modal>);
  const backdrop = screen.getByRole('dialog', { name: 'Settings' }), card = screen.getByText('a card');
  fireEvent.click(backdrop); // the tap that opened it
  fireEvent.pointerDown(card);
  fireEvent.click(backdrop); // a drag out of the card
  fireEvent.pointerDown(backdrop);
  fireEvent.click(card);
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.pointerDown(backdrop);
  fireEvent.click(backdrop);
  expect(onClose).toHaveBeenCalledTimes(1);
  rerender(<Modal label="Settings" onClose={onClose} dismissOnBackdrop={false}><span>a card</span></Modal>);
  fireEvent.pointerDown(backdrop);
  fireEvent.click(backdrop);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('has the focus while it is up, and gives it back', () => {
  render(<button>Play</button>);
  const play = screen.getByText('Play');
  play.focus();
  const { unmount } = render(<Modal label="Settings"><button>one</button><button>two</button></Modal>);
  expect(document.activeElement).toBe(screen.getByRole('dialog'));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(screen.getByText('two'));
  unmount();
  expect(document.activeElement).toBe(play);
});

it('on its way out it takes no pointer and owns no touch: the first one after a close is the world\'s', () => {
  const page = (open: boolean) => <MotionProvider><AnimatePresence>{open && <Modal key="m" label="Settings"><m.div exit={{ opacity: 0 }} transition={{ duration: 5 }}>card</m.div></Modal>}</AnimatePresence></MotionProvider>;
  const { rerender } = render(page(true)), dialog = screen.getByRole('dialog');
  expect([!!ownsTouch(dialog), dialog.style.pointerEvents]).toEqual([true, '']);
  rerender(page(false));
  expect([dialog.isConnected, !!ownsTouch(dialog), dialog.style.pointerEvents]).toEqual([true, false, 'none']);
});
