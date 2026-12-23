# 2026-12-23: A controller plays the whole game, the view keeps the foe, and blows have weight

- **A controller sends what keys and the mouse send** (`input/gamepad.ts`): a button is its key's own event, so nothing
  downstream knows. The sticks are their own: `inputState.stick` walks every way at every pace, and a thumb on the glass
  now has the same stick, where it had eight ways and one speed. In a menu the D-pad goes to the control that lies that
  way. It needs no pointer lock: `requestGameLock` raises `active` itself while a controller is held.
- **The view turns after whom the player fights** (`fight/follow.ts`) once they have let it be for a moment: a thumb that
  attacks cannot look round too. Under a mouse it does little. It never pulls against a look.
- **Three recorded blows nobody could reach are in:** the first cut of a run is a leap, a press in the air is a plunge
  that waits for the ground and shakes it, and a great blow let go early is a heavy one.
- **What is thrown lands.** Great blows lift whom they meet; where a body comes down there is dust, sound and a shudder;
  one thrown against a wall is hurt and dazed by it (`mobSlide.slams`). All of it is told through `fight/thuds.ts`.
