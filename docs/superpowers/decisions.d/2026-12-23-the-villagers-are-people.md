# The villagers are people (2026-12-23)

The four neighbours of the Hearth and the two settlers of the road were clay figures two heads too tall, with keyed waves. They are now real
bodies (`scripts/art/sculpt/cast/_village.py`, on `human.py`) at a person's height, 1.64 to 1.82 m, in dropped cloth, and they move by
recordings (`scripts/art/motion/moves/folk.py`): each stands in their own way, waves as you come up, and goes back to work when you leave.

- `render/folk.ts` decides what a neighbour does. It replaces the keyed wave and work clips and `folkPose`.
- Mara's hammer lands on her own anvil (`tests/render/folk.test.js` holds the two together); Old Pike holds his pike upright whatever the rest
  of him does (`Cut.staff`).
- They share a hero's skeleton but have about two thirds of a hero's hair, no lashes, and one sheet of 1024: six of them stand in one square.
