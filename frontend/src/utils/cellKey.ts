// cellKey.ts: a cell's name, `x_y_z`, as it comes from a save or from another's page. A cell has one spelling: `0100_070_05` would be the
// same ground under another name, for which no rule about who built there answers.
const WHOLE = '(0|-?[1-9]\\d{0,6})';
const KEY = new RegExp(`^${WHOLE}_(0|[1-9]\\d{0,2})_${WHOLE}$`);

/** `x_y_z` as three numbers, or null. */
export function cellKeyParts(key: unknown): [x: number, y: number, z: number] | null {
  const m = typeof key === 'string' ? KEY.exec(key) : null;
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
