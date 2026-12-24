# two.sh nameA "poseA" hourA nameB "poseB" hourB : two draws at once on REPO, biome in BIOME; OVER=1 heights over the ground
export REPO=${REPO:-/tmp/chk7/frontend} SIZE=${SIZE:-900x506} FILM=${FILM:-5} T=${T:-108} SCENE=${SCENE:-/tmp/draw/marsh3.tsx}
bash /tmp/draw/world.sh $1 "$2" $3 > /tmp/two1.txt 2>&1 < /dev/null & a=$!
[ -n "$4" ] && bash /tmp/draw/world.sh $4 "$5" $6 > /tmp/two2.txt 2>&1 < /dev/null & b=$!
wait $a $b; grep -hiE "error|cannot" /tmp/draw/$1.log | grep -v Audio | head -3
