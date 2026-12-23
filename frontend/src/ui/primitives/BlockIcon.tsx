import type { ComponentProps } from 'react';
import { BLOCK_TYPES } from '../../world/Blocks.js';
import { BLOCK_PAINT } from '../../theme/tokens.ts';
import type { BlockKey } from '../menu/names.ts';

// A block as the player will place it: a cube seen from above its near corner, lit from the fire's side, with a few of its
// own pixels on each face.
const mix = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * k)));
  return `rgb(${ch(16)} ${ch(8)} ${ch(0)})`;
};
const WOODY: ReadonlySet<BlockKey> = new Set(['wood', 'birch_wood', 'chest']);

export function BlockIcon({ type, size = 32, ...props }: Omit<ComponentProps<'svg'>, 'type'> & { type: BlockKey; size?: number }) {
  const color = BLOCK_TYPES[type]?.color;
  if (!color) return null;
  // Grass is a green top over earth; every other block is one material.
  const side = type === 'grass' ? BLOCK_PAINT.earth : color;
  const see = 'transparent' in BLOCK_TYPES[type] ? 0.72 : 1;
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden data-block={type} {...props}>
      <g opacity={see}>
        <path fill={mix(color, 1.12)} d="M16 2.5 29 9 16 15.5 3 9Z" />
        <path fill={mix(side, 0.9)} d="M3 9 16 15.5V30L3 23.3Z" />
        <path fill={mix(side, 0.58)} d="M29 9 16 15.5V30L29 23.3Z" />
      </g>
      {type === 'grass' && <><path fill={mix(color, 0.92)} d="M3 9 16 15.5V19L12.8 17.4V19.6L9.6 18V16L6.2 14.3V16.6L3 15Z" /><path fill={mix(color, 0.62)} d="M29 9 16 15.5V19L19.2 17.4V20L22.4 18.4V15.8L25.8 14.1V16L29 14.4Z" /></>}
      {WOODY.has(type) && <path fill="none" stroke={mix(side, 0.5)} strokeWidth="1" d="M3 14 16 20.6 29 14M3 18.6 16 25.2 29 18.6" />}
      {type === 'chest' && <path fill={BLOCK_PAINT.lock} d="M14.4 18.2 16 19 17.6 18.2V22L16 22.8 14.4 22Z" />}
      {type === 'lantern' && <path fill={BLOCK_PAINT.glow} d="M6 13.4 13 17V24.6L6 21ZM26 13.4 19 17V24.6L26 21Z" />}
      {!WOODY.has(type) && type !== 'lantern' && <>
        <path fill={mix(side, 1.12)} opacity=".7" d="M5 19 8.2 20.6V23L5 21.4ZM10 13.8 13.2 15.4V18L10 16.4Z" />
        <path fill={mix(side, 0.42)} opacity=".6" d="M19 21 22.2 19.4V22L19 23.6ZM24.4 13.8 27 12.5V15L24.4 16.3Z" />
      </>}
    </svg>
  );
}
