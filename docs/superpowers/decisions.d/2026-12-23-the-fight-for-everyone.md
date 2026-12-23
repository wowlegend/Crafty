# 2026-12-23: The new fight is on for everyone

- **On by default.** The blade's own sweep decides who is struck, a guard and a parry answer blows, and only the two who
  meet freeze. `?fight=off` still gives the old way while it is compared; the old code goes once nothing misses it.
- **Two views.** Behind the hero first, the hero's eyes at a press (V, the corner button on touch, Settings), remembered.
  Everything that aims reads the hero's eye (`eyeOf`), never the drawn camera, so both views hit the same.
- **A finisher** ends a beaten foe who still stands (staggered, two fifths of its health or less, no more than the blow
  is worth). It is for bodies of a person's height: a small one has nothing to come down on, a giant has its own fight.
- **A pack leaves room.** After one stagger, blows only make the hero flinch for a short while, and a guard or a cut
  breaks out of a stagger half-way. Before, two foes taking turns could hold the hero until death.
- **A guard gives way to a blow asked for behind it,** so the answer to a parry works with the guard still held. A parry
  counts from the press, not from when the guard comes back up.
- **The mouse digs unless a foe stands before the eye, on the same floor, with no wall between.** Neighbours and
  animals are struck only when looked right at.
