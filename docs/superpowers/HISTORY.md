# Crafty: the history so far

A one-page digest for a session that starts cold. It is history, not status: live state is `npm run orient`, open work
is `memory/registry.jsonl`, and decisions are `docs/superpowers/DECISIONS.md`. Much of what follows was built by far
weaker models; it explains how things got here and binds nothing (DECISIONS 2026-12-13 item 595).

## Eras (commits per month in brackets)

- **2025-06 to 2026-04, the prototype (about 35).** A voxel terrain, combat and a UI in one large `App.jsx`, then a
  cleanup, a Vite upgrade and the first decomposition into components and a zustand store.
- **2026-05 to 2026-06, the SOTA push (about 1,240).** Kevin worked locally on an M3 Max with many agent sessions.
  Rapier's character controller, the miniplex ECS, a worker for mob AI, the greedy mesher, post-processing, a
  deterministic capture clock and the first e2e harness. Unity was considered and rejected in June; Unreal, Godot and
  Babylon were never evaluated. The art direction of record became bold-flat toon ("Vanguard+Toon", references
  Hytale, Fortnite, Brawl Stars). Nothing ever aimed at a Zelda-like or realistic look.
- **2026-07 to 2026-09, the loop (about 760).** An autonomous command loop with audits, capture determinism,
  terrain and grass work, the registry of open findings and long fights with GL errors and flaky captures.
- **2026-10, the reset (about 1,260).** Kevin delegated full authority (items 14, 16): one short CLAUDE.md,
  `npm run orient`, a cursor, PR landing with a required `ci ok`, closed records moved behind the tag
  `records/2026-10-29`, registry v2. Waves W1 and W2 rebuilt the HUD, the hands, the material grammar, the forge,
  talents and quests. W3-A, the First Night (a siege that makes the Hearth matter), reached phase 2a (PR #83) and was
  paused by Kevin on 2026-11-01; the rest of its branch never reached GitHub.
- **2026-11 to 2026-12, WebGPU (about 350).** three r187 and a WebGPU/TSL renderer behind `?renderer=webgpu`, steps 1
  to 4 merged; step 5 (make it the default) waited on Kevin's device frames (item 583). Most of December went into
  e2e timing flakes on CI's software GPU.
- **2026-12-13, resumed.** Kevin lifted the pause and set the priorities (item 595): maximal autonomy, merge on green,
  visuals first, then gameplay, performance and sound; free to change or delete anything, his own decisions included.

## What the history teaches

- **Looks were judged by eye on Kevin's laptop.** A cloud session has no real GPU, so the look needs a substitute
  that CI can produce, or it stays unjudged.
- **The harness outgrew the game** (about 84k LOC of scripts and tests beside 53k of game). A new gate earns its
  place by catching a real regression; flake work is timeboxed.
- **The first minute matters most to Kevin** ("what is the point?", "where do I go?"): every system should make the
  opening clearer.
- **The visual quick wins already in the registry** (dark structures at low sun, the midnight maroon brazier, the
  low-tier shadow frustum, god-ray and bloom glare, the near-far seam, the baked block light) were deferred behind
  process work for months.
- **Not reachable from the cloud:** Kevin's local agentic-brain repo and any branch that only lived on his Mac.
