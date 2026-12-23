# The four beast forms have bodies

The beast a player turned into was a dozen glowing boxes, drawn by two code paths: the player's own and a friend's.

- Each form is one sculpted, rigged model (`scripts/art/sculpt/cast/form_*.py`): a fire dragon, an ice bull, a thunder hawk,
  a crystal golem. Both the player and their friends see it through `render/BeastBody.tsx`.
- What it plays comes from what its player does (`render/beastForms.ts` `beastPose`), and the pace of a walk is the ground
  the body covers, so no foot slides. The body turns toward where it goes and back to the look when it strikes.
- The held view behind the beast already existed (`game/transformCam.js`). It hangs 5.6 m back now, since the bodies are
  larger than the boxes. When a wall folds the boom into the body, or in first person, the body draws nothing and still
  casts its shadow.
- A bound legendary used to add boxes on the beast's head. It now lends the beast the colour it burns with.
