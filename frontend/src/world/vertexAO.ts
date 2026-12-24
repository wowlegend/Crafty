/** How open a corner of a cube's face is, 3 for the open and 0 for the darkest: `side1`, `side2` and `corner` say whether the three
 *  blocks that touch it in front of the face are solid. Between two solid sides it is dark whatever the third is. */
export function cornerAO(side1: number | boolean, side2: number | boolean, corner: number | boolean) {
  if (side1 && side2) return 0;
  return 3 - ((side1 ? 1 : 0) + (side2 ? 1 : 0) + (corner ? 1 : 0));
}
