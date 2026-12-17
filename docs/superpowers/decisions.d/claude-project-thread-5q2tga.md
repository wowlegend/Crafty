## 2026-12-17 (the standing trees as their Blender models) — [LOOP]

D+1. **The world's standing trees are drawn as their authored Blender models** (frontend/scripts/art/build-tree.py,
frontend/src/render/treeField.js, frontend/src/render/TreeField.jsx, frontend/src/world/treeSpots.js). A voxel tree, a
trunk column under a cube of leaf blocks, was the cubiest thing in every forest frame, against the "Smooth land" look
the user picked on Dec 14. Seven kinds (oak, pine, snowpine, acacia, jungle, willow, bush) are scripted Blender models,
19 to 70 KB each, rebuilt byte for byte by check-models.sh. The blocks stay in the chunk's data, so chopping, drops,
picking and the first-tree quest read wood as before; a tree whose trunk is whole leaves the drawn mesh, is drawn as one
instance of its kind and keeps a collision trimesh where its cells were; break any trunk cell and that tree is cubes
again. Both ground modes place the model: on the cube ground on the trunk's foot cell, on the smooth ground on the
surface under it. Reflection: the tree work was built on the world thread's unlanded branch and waited for it; a lane
that builds on another lane's branch should name that PR as its base in its task, so it is queued the moment the base
lands. The first CI run of the models ran the e2e suite 34% slower than main on the same tests (up to 4x in forest scenes,
two shards past their cap): every loaded tree is an instance, drawn again into the shadow map. A leaf mass is now an
icosphere of level 2, not 3 (the oak 2988 triangles to 828, the seven kinds 16624 to 8704), and a test holds each kind
the game draws at 2600 or fewer (src/render/treeModelBudget.test.jsx). Reflection: a model's cost is its triangles
times the instances on screen; the budget belongs beside the model when it is made, not found from a slow CI run.
