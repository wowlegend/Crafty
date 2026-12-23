# Friends are sculpted travellers in their own colour (2026-12-23)

A friend was built in code from bevelled blocks with an ink line. Now each is one of four sculpted heads on one body
(`scripts/art/sculpt/cast/_hero.py`), in the gloves, bracers and ember stones every player sees on their own hands.

- **The clothes are woven nearly white and dyed in the game**, from the friend's colour, through the vertices. Four models
  make thirty-two friends, and no shader knows of it.
- **The motion stayed.** `Friends.jsx` still works a pose of fifteen joints out of what a friend's record says; `heroBody.tsx`
  turns it onto the sculpted skeleton. The twenty clips sculpted for the heroes were dropped: they could not aim, roll the way
  a friend is going or mix a swing into a run as the worked-out pose does.
