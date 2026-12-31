#!/bin/sh
# Every head of hair a player can choose, on every hero (style.py), two at a time: sh cast/styles.sh out/ [style…]
# PY: the python with bpy. Then: scripts/art/repack-models.py on each.
cd "$(dirname "$0")/.." && out="$1" && shift
for s in ${*:-shaven crop crest long twists buns}; do for h in warden wayfinder spellblade tansy; do echo "$s $h"; done; done |
  xargs -P 2 -L 1 sh -c '[ $1 = shaven ] && t=2600 || t=1500; STYLE=$1 HERO=$2 ${PY:-python3} bake.py style "$0/style_$1_$2.glb" --size 512 --tris $t 2>&1 | tail -1' "$out"
