# The Ember Hook (2026-12-23)

A grappling hook, owned through `hasPower('hook')` like the kite (`?travel=1` hands both out). Q or its touch button.

- **It bites anything solid within 38 m**, dug and built walls included, and a near miss still bites (two rings of tries).
  A mark shows what it would bite. It costs nothing to throw: its limits are reach and what is there.
- **A tap rides the line to its end**: up over the edge when it bit near one, hanging there when it did not. **A hold lets
  go at the release**, with the haul's speed, so letting go halfway is the swing. Back (S) stops the winding: a pendulum.
- An anchor on a body that moves is kept in that body's own frame, so the giant boss carries the hook and its rider.
- A press that begins and ends between two frames still counts (`takePress`, input/inputState.js): on a slow frame it was
  read as no press at all.
- The line is drawn in the world and starts at the off hand, which the hands' own lens draws; `lineHand` ties the two.
