#!/bin/sh
# Rebuild the cast into src/render/models: `build-all.sh [who ...]`, every one with no name given. Two at a time.
# BPY_PYTHON names a Python with Blender's module (pip install bpy==5.3.1 scipy).
here=$(cd "$(dirname "$0")" && pwd)
models="$here/../../../src/render/models"
py=${BPY_PYTHON:-python3}
all="husk:mob-husk bonepicker:mob-bonepicker emberhusk:mob-emberhusk mossbrute:mob-mossbrute settler_a:mob-settler-a
settler_b:mob-settler-b smith:hub-smith guide:hub-guide merchant:hub-merchant healer:hub-healer hand_r:hand-right hand_l:hand-left
sword_stone:sword-stone sword_iron:sword-iron sword_diamond:sword-diamond wand:wand"
for pair in $all; do
  who=${pair%%:*}
  if [ $# -gt 0 ]; then case " $* " in *" $who "*) ;; *) continue ;; esac; fi
  echo "$pair"
done | xargs -P 2 -I{} sh -c 'p={}; '"\"$py\" -I \"$here/build.py\""' "${p%%:*}" "'"$models"'/${p#*:}.glb" | tail -1'
