import { parse } from '@babel/parser';

/** The source with every comment replaced by spaces (offsets kept), so a comment naming a symbol cannot stand in for it. */
export function blankComments(src) {
  const chars = [...src];
  for (const c of parse(src, { sourceType: 'module', plugins: ['jsx'] }).comments || []) {
    for (let i = c.start; i < c.end; i++) if (chars[i] !== '\n') chars[i] = ' ';
  }
  return chars.join('');
}
