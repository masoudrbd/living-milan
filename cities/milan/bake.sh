#!/bin/sh
# Milan's recipe: the worldwide bake (tools/bake/world.sh), after mending ATM's GTFS.
# ATM's published shapes.txt is broken for every tram and bus line (their points all sit near 0°N 4°W; only the metro's are
# right), so the tram lines are rebuilt from the stops each trip calls at before the worldwide bake draws them.
# Run through `npm run bake` (tools/bake.sh), which sets ROOT, G (downloads) and OUT (tiles).
set -e
: "${ROOT:?run this with: npm run bake}"; cd "$ROOT"; C=cities/$CITY
mkdir -p "$G/misc"
V=$ROOT/.geo/venv-world
[ -x "$V/bin/python" ] || { uv venv -q --python 3.12 "$V"; uv pip install -q --python "$V/bin/python" -r tools/bake/requirements.txt; }
# world.sh fetches the first GTFS in bake.json to gtfs_0.zip and keeps a file already there, so fetch and mend it first
U=$("$V/bin/python" -c "import json; print((json.load(open('$C/bake.json')).get('gtfs') or [''])[0])")
Z=$G/misc/gtfs_0.zip
if [ -n "$U" ]; then
  [ -s "$Z" ] || { echo "downloading $U"; curl -fSL --retry 3 -o "$Z.part" "$U" && mv "$Z.part" "$Z"; }
  "$V/bin/python" $C/bake/stop_shapes.py "$Z"
fi
exec sh tools/bake/world.sh
