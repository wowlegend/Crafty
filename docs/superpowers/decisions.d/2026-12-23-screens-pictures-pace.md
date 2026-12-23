# Three checks for what the eye and the clock used to find (2026-12-23)

Of the deep review's 205 bugs, 19 were on a screen anyone could open, 22 in a picture and 10 in the pace of frames. No test
looked at any of them.

- **Screens.** One spec raises every panel and notice at eight sizes in both languages and measures boxes and colours. It
  replaces checks that looked for one word in one panel.
- **Pictures.** `npm run draw` draws the game with no browser, so the land, the missions' places, the models and the cast are
  drawn on every change in two minutes, and each part is taken away in turn: if the picture does not change, the part was not
  in it. No stored picture to compare with: the look changes daily, and a comparison would be red daily. Of 14 faults put in
  on purpose (a shader that fails, a black ground, trees that never pass their cut-out, a misnamed model, a sea of no size, no
  sunlight) it notices all 14.
- **Pace.** The same minute of play in the build before and the build now, turn about on one machine: the page's own time a
  step, the draw calls, the triangles. Red over 1.3 times. Stored numbers were tried before and meant nothing on another
  machine.
- **By hand.** Someone who is told only a goal plays from the pictures alone. It is not a check; it says what is unclear. The
  first one held the first night in 135 looks and named 18 things that puzzled them.
