# 2026-12-23: gold in the giant's cracks

Each crystal a player breaks mends a quarter of the giant: gold runs from that crystal down the cliffs and out along the claws in three
seconds, all of it is lit once the giant lies down in peace, and it drains when the giant wakes for a rematch (the look guide's rule: gold
is what has been mended).

- **The net is baked, not drawn at load.** `scripts/art/giant/gold.ts` walks the cheapest way over the model where a crack in its own
  picture is cheap, so gold lies in cracks that are there. Run it again after `build.py`.
- **Each line is cut out of the model's triangles**, so it lies on the rock exactly: no lift, no flicker, and it moves with the bone the
  rock hangs on. A mask in the body's material was the other way; the ground's picture goes round the shell four times, so a mask could
  not tell one crystal's quarter from another's.
- **One draw, two small materials:** `goldLook.ts` and its node twin `goldNode.ts`. A shared gold surface replaces those two and nothing else.
- **On WebGPU it writes nothing but colour** (`mrtNode`): a transparent thing that joins the temporal filter's mask is shown without its
  history, and a line thinner than a pixel then crawls.
