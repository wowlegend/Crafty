## 2026-12-18 (REVIEW:first-night:j1-engaged-spread: a night-1 pair from opposite bearings) — [LOOP]

D+1. **A siege pair stands as far apart as the land allows** (`night/siegeDirector.js` `chooseBearings`). J1 on
   00f7da38 passed seed 2 whole, but seed 1 held its flame at 1.0: its marchers came 90 degrees apart, so a defender
   at the brazier met both in turn 6.5 m out. Among sets with as many land bearings and reaching marchers, the pair
   furthest apart now wins, counted only where both bearings hold land two probes out, so a shoreline bearing earns no
   width and the land sum still decides there (the 90-degree `rich` case keeps its pick). Unit test and mutations
   OB1 and OB2 red; the next J1 run on CI judges the flame. **Reflection:** the engaged-time target held while the
   flame never dipped, so a played night needs both numbers read together before a tune is called done.
