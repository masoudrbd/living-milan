#!/bin/sh
# Milan's recipe: the worldwide bake (tools/bake/world.sh), with three Milan steps before it and building records after.
#  1. Measured roof heights from the Comune di Milano (bake/heights.py) as height hints for the buildings, and from
#     Regione Lombardia's topographic database for Pavia's centre (bake/heights_rl.py).
#  2. Public transport routes from OpenStreetMap (bake/osm_routes.py).
#  3. ATM's GTFS mended (bake/transit_shapes.py): its tram and bus shapes are broken upstream, so they become the
#     OpenStreetMap routes of the same lines; the S, R and RE trains get a small GTFS of their own from OSM.
# Run through `npm run bake` (tools/bake.sh), which sets ROOT, G (downloads) and OUT (tiles). Unattended and repeatable:
# REFRESH=1 fetches every source again (OpenStreetMap, Overture, ATM, the Comune's heights) instead of reusing downloads.
set -e
: "${ROOT:?run this with: npm run bake}"; cd "$ROOT"; C=cities/$CITY
mkdir -p "$G/misc" "$G/osm"
V=$ROOT/.geo/venv-world
[ -x "$V/bin/python" ] || { uv venv -q --python 3.12 "$V"; uv pip install -q --python "$V/bin/python" -r tools/bake/requirements.txt; }
PY=$V/bin/python
# DuckDB fetches its extensions over plain http, which some networks refuse: fetch them over https first
"$PY" -c "import duckdb; c = duckdb.connect(); c.execute('install spatial; install httpfs')" 2>/dev/null || {
  D=$HOME/.duckdb/extensions/v$("$PY" -c "import duckdb; print(duckdb.__version__)")/linux_amd64; mkdir -p "$D"
  for e in spatial httpfs; do curl -fsSL --retry 3 "https://extensions.duckdb.org/${D#*extensions/}/$e.duckdb_extension.gz" | gunzip > "$D/$e.duckdb_extension"; done; }
if [ -n "$REFRESH" ]; then
  rm -f "$G/osm/region.osm.pbf" "$G/osm/layers.pkl" "$G/misc/gtfs_"*.zip "$G/misc/heights.geojson" "$G/misc/heights_rl.geojson" "$G/misc/osm_routes.json"
  rm -rf "$G/overture"; mkdir -p "$G/overture"
fi
get() { [ -s "$2" ] || { echo "downloading $1"; curl -fSL --retry 3 -o "$2.part" "$1" && mv "$2.part" "$2"; }; }
cfg() { "$PY" -c "import json,sys; v=json.load(open('$C/bake.json')).get(sys.argv[1]); print('\n'.join(v) if isinstance(v,list) else (v or ''))" "$1"; }
[ -s "$G/misc/heights.geojson" ] || "$PY" $C/bake/heights.py "$G/misc/heights.geojson" || echo "the Comune's roof heights could not be fetched; heights come from OpenStreetMap and Overture alone"
[ -s "$G/misc/heights_rl.geojson" ] || "$PY" $C/bake/heights_rl.py "$G/misc/heights_rl.geojson" "$C/bake.json" || echo "Regione Lombardia's heights could not be fetched; Pavia's heights come from OpenStreetMap and Overture alone"
get "$(cfg osm)" "$G/osm/region.osm.pbf"
B=$("$PY" -c "import json; b=json.load(open('$C/city.json'))['bounds']; print(f\"{b['south']},{b['west']},{b['north']},{b['east']}\")")
[ -s "$G/misc/osm_routes.json" ] || "$PY" $C/bake/osm_routes.py "$G/osm/region.osm.pbf" "$G/misc/osm_routes.json" "$B"
# world.sh fetches the first GTFS in bake.json to gtfs_0.zip and keeps a file already there, so fetch and mend it first
U=$(cfg gtfs | head -1)
[ -z "$U" ] || get "$U" "$G/misc/gtfs_0.zip"
"$PY" $C/bake/transit_shapes.py "$G/misc/gtfs_0.zip" "$G/misc/osm_routes.json" "$G/misc/gtfs_9.zip"
sh tools/bake/world.sh
# a record for well-known buildings: the Comune's heritage list and Wikidata, beside the tiles (bake/records.py)
mkdir -p "$G/records"; [ -z "$REFRESH" ] || rm -f "$G/records/wikidata.json"
"$PY" $C/bake/fetch_wiki.py "$G/records" || echo "Wikidata did not answer; records carry no Wikipedia links this time"
"$PY" $C/bake/records.py "$G/records" "$OUT"
