#!/bin/sh
# Rebuild the cast into src/render/models: `build-all.sh [who ...]`, every one with no name given.
# BPY_PYTHON names a Python with the README's packages. A character is baked (about a minute); hands and swords are still clay.
here=$(cd "$(dirname "$0")" && pwd)
models="$here/../../../src/render/models"
py=${BPY_PYTHON:-python3}
clay="hand_r:hand-right hand_l:hand-left sword_stone:sword-stone sword_iron:sword-iron sword_diamond:sword-diamond wand:wand"
all="siltwarden:mob-siltwarden:2048:26000 duskhound:mob-duskhound:1024:11000 ox:mob-ox boar:mob-boar spider:mob-spider
skitterling:mob-skitterling husk:mob-husk bonepicker:mob-bonepicker emberhusk:mob-emberhusk mossbrute:mob-mossbrute settler_a:mob-settler-a
settler_b:mob-settler-b smith:hub-smith guide:hub-guide merchant:hub-merchant healer:hub-healer"
wanted() { [ $# -eq 1 ] || { w=$1; shift; case " $* " in *" $w "*) return 0 ;; *) return 1 ;; esac; }; }
for pair in $all; do
  IFS=: read -r who name size tris <<EOF
$pair
EOF
  wanted "$who" "$@" && "$py" "$here/bake.py" "$who" "$models/$name.glb" --size "${size:-1024}" --tris "${tris:-16000}" | tail -1
done
for pair in $clay; do
  who=${pair%%:*}
  wanted "$who" "$@" && "$py" "$here/build.py" "$who" "$models/${pair#*:}.glb" | tail -1
done
