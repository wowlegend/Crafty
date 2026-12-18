## 2026-12-18 (First Night: placeholders and the played night's trace) — [LOOP]

D+1. **`land.mjs prepare` refuses to push a D+n the fold left behind** (`strayPlaceholders`). After the merge and the
   fold it greps the tree: a D+n outside a code span in prose, or a citation of one in code, fails prepare with the
   lines, and nothing is pushed. The fragments and the files that teach the notation are left alone. Two such
   placeholders reached main from #138's hand renumbering: `AUDIT:ultra-1101:5-render-5` cited D-plus-15 for item 768,
   and `dragonDamagePath.test.jsx` cited D-plus-16 for item 769; both now carry the real numbers. The check also
   flags a code citation the fold does not renumber, such as "items 797 and D+n", so its writer reshapes it.
   Gated in `tests/scripts/land.test.js` (mutation-proven: always false, no code-span strip, the manual not exempt,
   the narrower code pattern).
D+2. **The played night's trace readings live in `_firstNight.mjs`, and a node gate drives them** (`distXZ`,
   `marchersAt`, `hostilesNear`, `traceRound`; `tests/gates/first-night-trace-gates.test.js`). This follows item
   797: the trace only runs on a GPU in a job that is not required, so its readings are now driven in every unit run
   on rows the seam's own `mobList` makes. The probe's behaviour is unchanged (mutation-proven, four mutants red).
D+3. **Reflection.** A number written by hand escapes every check that numbers by machine: the fold renumbers what
   the branch touched, and #138 renumbered sixteen items after a lost lock without it, so two citations sat on main
   as placeholders for a day. The fix is the check at the one step every landing passes (prepare), not a note to be
   careful. Writing D+2's own citation showed the gap in the first version of the check: a code comment reading
   "items 797 and D+n" was neither renumbered nor flagged, so the check now reads any D+n on a line that cites items.
