## 2026-12-18 (AUDIT:ultra-1101:5-render-2: the dragon's fireball reads from the way it flew) — [LOOP]

D+1. **A fireball's hit reads from 4 m back along its flight** (`game/dragonMoves.js` `fireballSource`,
   `render/BossEntity.jsx`). It bursts on its mark and hits a player within 1.6 m of it, so the burst point that was
   passed as the hit's source stood beside the player's feet, and the damage glow pointed wherever the player stood off
   the mark. Read back along the flight, as an arrow's hit already is, the glow points toward the dragon. Lava keeps
   its zone centre: the glow points at the middle of the burn and the way out is away from it. Gated through the real
   store in `tests/gates/dragon-hit-source-gates.test.js` (mutation-proven); the row closes.
D+2. **Reflection.** The row's earlier pass gave each hit "a source" and stopped there; a source is only right when
   the angle it makes is. The gate now reads the angle the store writes for a placed geometry where the wrong source
   would point the other way, which is the shape any later hit-direction gate should take.
