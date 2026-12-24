/** `x_y_z` as three numbers, or null. */
export function cellKeyParts(key: string): [x: number, y: number, z: number] | null {
  const m = /^(-?\d{1,7})_(\d{1,3})_(-?\d{1,7})$/.exec(key);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
