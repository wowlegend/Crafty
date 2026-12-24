# great.sh name KIND FAR SIDE UP EYE HOUR
KIND=$2 FAR=$3 SIDE=$4 UP=$5 EYE=$6 SCENE=${LAB:-/tmp/draw}/great.tsx FILM=${FILM:-3} FPS=2 SIZE=${SIZE:-1200x700} bash ${LAB:-/tmp/draw}/world.sh $1 0 ${7:-10}; grep -E "GREAT|none of|POSE" ${LAB:-/tmp/draw}/$1.log | head -2
