# What the card is asked for in one picture, once it has settled: count.sh NAME ex,ey,ez lx,ly,lz HOUR (y may be +1.7). TIER=low for a phone's, GR= without a phone's own files.
cd "$CRAFTY" && export EYE=$2 LOOK=$3 HOUR=$4 AT=${AT:-20} DRAW_SEARCH=${GR-grass=small}
node scripts/dev/draw.mjs "$LAB/count.tsx" --finish --out "$LAB/$1.png" --size "${SIZE:-1195x550}" --drawn "${DR:-26}" > "$LAB/$1.log" 2>&1; grep -a '^COUNT\|^PASSES' "$LAB/$1.log" | head -60
