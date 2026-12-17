## 2026-12-17 (the look judge calibrated, the last flaky tests) — [LOOP] the coordinator's next round after PR #125 (items 2 to 4 of its report)

D+1. **The look judge reads the median of the paired changes, and names a frame only past its own measured noise.**
Fourteen look.yml runs on unchanged look code (6 on 2026-12-17, 8 on 2026-12-13, compared only within a day) are the
noise floor. The old rule compared the PR's median over all its valid frames with main's median over the paired ones;
which frames each run kept moved that difference as far as -0.042 with nothing changed, against a tolerance of 0.05,
so an unchanged PR could be refused. The median of each frame's change against its own twin moved at most -0.023, so
the 0.05 tolerance now has twice the noise as margin. Per frame, CLIP's score swings with the live world: coast at
dusk by as much as 0.53, the forest edge and the snow terrace at night by 0.34 to 0.38, while the eye-level frames
move by 0.02 to 0.19; at a flat 0.12, 123 of 2190 same-code comparisons were named. Each frame's worst same-code drop
is now in `look-reference.json` (`frameNoise`), and a frame is named only past that plus 0.05. The statistics needed
no change: across the 14 runs no defect flag (crushed, blown, noisy) fired, and the largest noise reading was 0.0072
against the day limit of 0.009. Reflection: the tolerance was set from one run, and the runs to measure it had
already been published by the judge's own sheets (`refs/look/*`); reading them took one script. The process fix is the
`frameNoise` table itself, which says which runs set it, so the next calibration reruns that script on newer sheets.
