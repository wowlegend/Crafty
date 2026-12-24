// The input types a key types into. A checkbox, a button or a slider takes no text, so the game's keys stay live on them.
const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image']);
/** Whether what has the focus is typed into. */
export function isTextEntry(at: EventTarget | null) {
  if (!at || typeof at !== 'object') return false;
  const target = at as Partial<HTMLInputElement>;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return tag === 'INPUT' && !NON_TEXT_INPUTS.has(String(target.type || 'text').toLowerCase());
}
