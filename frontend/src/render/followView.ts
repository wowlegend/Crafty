// Whether the first-person follow placed the camera this frame (the Player's loop, player/view.ts): the shake of a crit alone puts
// the camera over a metre off the eye, so where it stands cannot say. The loop clears this at the top of every frame and sets it in
// the follow, so a reveal, a lookbook pose and death leave it clear. Read as the frame draws (BeastAvatar.tsx).

let _follow = false;

/** The Player's loop: whether its follow branch placed the camera this frame. */
export function markFollowView(on: boolean) {
  _follow = on;
}

/** Whether the first-person follow placed the camera this frame. */
export function followHoldsView() {
  return _follow;
}
