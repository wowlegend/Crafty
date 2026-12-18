## 2026-12-18 (the low tier keeps the sun's one shadow map) — [LOOP]

D+1. **The low tier keeps the sun's one shadow map; the cascades draw at med and high** (frontend/src/render/sunCascades.js,
Atmosphere.jsx, GameScene.jsx; supersedes the low tier's splits in item 833). After #150 landed, two specs of the WebGPU
e2e arm that passed on main before it went red on its sha. feedback-grammar's planted windup read the zombie's body 14%
brighter mid-windup (0.253 -> 0.289, three tries alike): the near cascade resolves the head's shadow on the chest, and
the windup's lean moves it, so the body's light changes with the pose, not with any tint. frame-cap measured 0.9 to 1.9
fps where main's run read 1.4 to 3.3, too slow for its 1 fps cap and for the tier governor to step: three cascades are
three shadow passes a frame. The low tier is the weak device's tier and the suite's, so it keeps one pass and the one map
it had; a change across low and med mounts a new sun light (its key), since three compiles a light's shadow into the
lighting once and a new light is a new lighting hash. Med and high keep the sharper cascades. Reflection: the WebGPU arm
is not a required check, so #150 landed with it red and unread; a renderer change now reads that arm's verdict on its
own sha before it claims the lock (.claude/rules/game-code.md). The first push of this fragment lacked its dated heading, which only the full unit suite
reads; the commit now runs the fold's own check on every fragment (frontend/scripts/ci/fragments-fold.mjs).
