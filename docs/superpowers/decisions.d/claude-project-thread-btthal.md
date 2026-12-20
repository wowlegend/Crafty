## 2026-12-20 (the dragon arena on the real GPU) — [LOOP]

D+1. **The look run shoots the dragon arena when a change touches the dragon, so the authored dragon gets seen.**
`REVIEW:v2:dragon-real-gpu-look` has waited since 2026-12-13 because look.yml shot only the eye, hero and wild sets
and a cloud session cannot dispatch a workflow (403). The frames job now checks the PR's changed paths against the
base: one that names the dragon, or look.yml itself, adds `lookbook --sets dragon` into look/frames-dragon,
report-only with its own 20 minute limit, so it can never redden the WebGL verdict. look-publish puts those frames on
the sheet at refs/look/<sha> as frames-dragon/, unjudged (no baseline holds them), with each frame's own verdict
(dragon up and held in its pose) and the target's notes, which a session reads before it judges the look. Reflection:
a set that is opt-in and has no trigger is a set nobody shoots; the trigger is the path that would change the look.
