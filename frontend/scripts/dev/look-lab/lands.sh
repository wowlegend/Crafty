# lands.sh HOUR suffix : draws each land once, two at a time, on /tmp/hand10
export REPO=/tmp/hand10/frontend SIZE=900x506 FILM=5 T=112 OVER=1 SCENE=/tmp/draw/marsh3.tsx
one() { BIOME=$(echo $1 | tr -d 0-9) timeout 115 bash /tmp/draw/world.sh $1-$4 "$2" $3 > /dev/null 2>&1 < /dev/null; }
n=0; while read name at; do one $name "$at" $1 $2 & n=$((n+1)); [ $((n%2)) = 0 ] && wait; done < ${SPOTS:-/tmp/spots.txt}; wait; echo done
