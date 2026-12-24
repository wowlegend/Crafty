# beast.sh name "pose" hour clock fov : one draw with the beast in the sky
export PATH=/opt/node24/bin:$PATH REPO=/tmp/hand10/frontend SCENE=/tmp/draw/vista2.tsx SIZE=${SIZE:-1280x720} FILM=${FILM:-5} T=170
BEAST=$4 FOV=$5 bash /tmp/draw/world.sh $1 "$2" $3 > /tmp/$1.txt 2>&1 < /dev/null
