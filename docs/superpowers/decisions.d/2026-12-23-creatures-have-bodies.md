# The 28 creatures have bodies

Every creature a player can befriend was a pile of boxes, drawn by a renderer of its own and hopping in place of a walk.

- Each is one sculpted, rigged model, `render/models/creature-<id>.glb`, from `scripts/art/sculpt/cast/<id>.py`; the three stages of a
  line share one module (`_ember.py`, `_lynx.py`...), so a family is one place to change. They are fetched when first met.
- They are drawn as every other mob is (`render/CharacterBody.jsx`). The boxes, their renderer and the slot that carried it are deleted.
- A creature bound to you keeps its own colours. The jade wash stays for a bound monster, which would else read as a foe.
- The Field Guide shows the models themselves: `scripts/art/portraits/make.py` draws all 28 in half a minute.
- A creature's size in play (`size` in `game/creatureRoster.js`) is its model's own.
