## 2026-12-18 (REVIEW:w3b:row25-callers-unit-blind: the boot budget for the dragon-reach steps) — [LOOP]

D+1. **The boot budget rises 541 B to 672,672 B for the slam, zone and squad steps** (`scripts/ci/bundle-budget.mjs`).
   Items 820 and 821 moved three frame-loop reads of the dragon into pure steps (`applySlam`, `tickZoneEffects`,
   `squadOrders`) that take the dragon record and its options, so a gate can run them in node; the three systems load
   at boot, and the steps cost 541 B over the inline code they replace. Nothing to cut that is not the point of the
   change; the 38 B of slack main had left is kept. **Reflection:** prepare caught this before any push, as item 799
   meant; a pure-step refactor in a boot system is not free, so a lane that does one measures the boot chunk before it
   asks for a landing.
