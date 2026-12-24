# mix.sh nameA "poseA" hourA fovA nameB "poseB" hourB fovB : two draws at once, each with its own glass
export REPO=${REPO:-/tmp/w8/frontend} SCENE=${SCENE:-/tmp/draw/vista2.tsx} BEAST=1000 SIZE=${SIZE:-900x506} FILM=${FILM:-5} T=${T:-150}
FOV=$4 bash /tmp/draw/world.sh $1 "$2" $3 > /tmp/two1.txt 2>&1 < /dev/null & a=$!
FOV=$8 bash /tmp/draw/world.sh $5 "$6" $7 > /tmp/two2.txt 2>&1 < /dev/null & b=$!
wait $a $b; echo done
