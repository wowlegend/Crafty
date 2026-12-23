import { PAD_LABEL, type PadButton, type PadMaker } from '../../input/pad.ts';
import { cn } from './cn.ts';

const SHAPE: Partial<Record<PadButton, string>> = {
  south: 'm10 10 12 12m0-12-12 12', east: 'M23 16a7 7 0 1 1-14 0a7 7 0 1 1 14 0', west: 'M10 10h12v12h-12z', north: 'M16 8.6 23.4 21.4h-14.8z',
};
const WAY: Partial<Record<PadButton, number>> = { up: 0, right: 90, down: 180, left: 270 };
const FACE = new Set<PadButton>(['south', 'east', 'west', 'north']);

/** A controller's button as it looks in the hand: the four under the right thumb round and in their colours, the bumpers and
 *  triggers as they sit, a stick as a ring, the cross with the way to press lit. */
export function Pad({ button, maker, className }: { button: PadButton; maker: PadMaker; className?: string }) {
  const label = PAD_LABEL[maker][button];
  const kind = FACE.has(button) ? 'face' : button in WAY ? 'cross' : /stick|3$/.test(button) ? 'stick' : /2$/.test(button) ? 'trigger' : /1$/.test(button) ? 'bumper' : 'small';
  return (
    <span className={cn('pad', className)} data-pad={button} data-pad-kind={kind} data-pad-maker={maker}>
      {maker === 'playstation' && SHAPE[button] ? <svg viewBox="0 0 32 32" aria-hidden><path d={SHAPE[button]} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" /></svg>
        : kind === 'cross' ? <svg viewBox="0 0 32 32" aria-hidden><path d="M12 5h8v7h7v8h-7v7h-8v-7h-7v-8h7z" fill="currentColor" opacity=".32" /><path d="M12 5h8v7l-4 4-4-4z" fill="currentColor" transform={`rotate(${WAY[button]} 16 16)`} /></svg>
          : button === 'start' ? <svg viewBox="0 0 32 32" aria-hidden><path d="M9 10h14M9 16h14M9 22h14" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
            : button === 'select' ? <svg viewBox="0 0 32 32" aria-hidden><path d="M8 8h10v10h-10zM14 14h10v10h-10z" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" /></svg>
              : label}
    </span>
  );
}
