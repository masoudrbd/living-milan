"""Give Milan's transit lines their real tracks and streets:  transit_shapes.py <atm gtfs.zip> <osm_routes.json> <trains gtfs.zip>

ATM's GTFS (published by AMAT for the Comune di Milano) has shapes whose points all lie near 0°N 4°W for every tram and
bus line; only the metro's are right. Each broken tram, bus or trolleybus shape becomes the OpenStreetMap route of the
same line number (from osm_routes.py) that passes closest to the first and last stops of a trip using it, cut between
those stops. Where no route fits, the stops themselves, in order, make the line. Shapes that are already right are kept,
so running this twice changes nothing.

The suburban (S), regional (R, RE) and airport trains have no GTFS with shapes, so their OpenStreetMap routes are
written as a small GTFS of their own, which the bake draws as commuter rail. Route ids follow Trenord's GTFS ("S5",
"R23", and "RE_4" for RE4), so the scheduled Trenord trains (adapters/transit/trenord.ts) run on these lines.
"""
import collections, csv, io, json, math, os, re, shutil, sys, zipfile
import shapely
from shapely.geometry import LineString, Point
from shapely.ops import substring

src, routes_json, trains_zip = sys.argv[1:4]
R = json.load(open(routes_json))['routes']
K = 111320 * math.cos(math.radians(45.46))
def m(lon, lat): return (lon * K, lat * 111320)
OSM = collections.defaultdict(list)
for r in R:
    kind = {'tram': '0', 'bus': '3', 'trolleybus': '3'}.get(r['route'])
    if kind and r['ref']: OSM[kind, r['ref'].strip()].append(LineString([m(*p) for p in r['line']]))

z = zipfile.ZipFile(src)
rd = lambda f: csv.DictReader(io.TextIOWrapper(z.open(f), 'utf-8-sig'))
ok = lambda la, lo: abs(la) > 1 and abs(lo) > 1
shapes = collections.defaultdict(list)
for r in rd('shapes.txt'): shapes[r['shape_id']].append(r)
broken = {s for s, v in shapes.items() if not any(ok(float(r['shape_pt_lat']), float(r['shape_pt_lon'])) for r in v)}
routes = {r['route_id']: r for r in rd('routes.txt')}
kind_of = {rid: ('0' if r.get('route_type') == '0' else '3' if r.get('route_type') in ('3', '11') else None) for rid, r in routes.items()}
trip_of = {}
for t in rd('trips.txt'):
    s = t.get('shape_id')
    if s in broken and kind_of.get(t['route_id']) and s not in trip_of: trip_of[s] = (t['trip_id'], t['route_id'])
want = {v[0] for v in trip_of.values()}; calls = collections.defaultdict(list)
if want:
    for r in rd('stop_times.txt'):
        if r['trip_id'] in want: calls[r['trip_id']].append((int(r['stop_sequence']), r['stop_id']))
stops = {r['stop_id']: (float(r['stop_lat']), float(r['stop_lon'])) for r in rd('stops.txt')}

def row(s, i, la, lo): return {'shape_id': s, 'shape_pt_lat': f'{la:.6f}', 'shape_pt_lon': f'{lo:.6f}', 'shape_pt_sequence': str(i + 1), 'shape_dist_traveled': ''}
n_osm = n_stop = 0
for s, (trip, rid) in trip_of.items():
    seq = [stops[sid] for _, sid in sorted(calls.get(trip, [])) if sid in stops]
    if len(seq) < 2: continue
    a, b = Point(m(seq[0][1], seq[0][0])), Point(m(seq[-1][1], seq[-1][0]))
    best = None
    for L in OSM.get((kind_of[rid], routes[rid].get('route_short_name', '').strip()), []):
        pa, pb = L.project(a), L.project(b); d = a.distance(L) + b.distance(L) + (0 if pb > pa else 150)
        if best is None or d < best[0]: best = (d, L, pa, pb)
    if best and best[0] < 500 and abs(best[3] - best[2]) > 200:
        _, L, pa, pb = best; g = substring(L, pa, pb)
        pts = [(y / 111320, x / K) for x, y in shapely.get_coordinates(g)]; n_osm += 1
    else:
        pts = seq; n_stop += 1
    shapes[s] = [row(s, i, la, lo) for i, (la, lo) in enumerate(pts)]

if n_osm or n_stop:
    tmp = src + '.mend'
    with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as out:
        for info in z.infolist():
            if info.filename == 'shapes.txt':
                buf = io.StringIO(); w = csv.DictWriter(buf, ['shape_id', 'shape_pt_lat', 'shape_pt_lon', 'shape_pt_sequence', 'shape_dist_traveled'], extrasaction='ignore')
                w.writeheader()
                for v in shapes.values(): w.writerows(v)
                out.writestr('shapes.txt', buf.getvalue())
            else:
                with z.open(info) as x, out.open(info.filename, 'w') as y: shutil.copyfileobj(x, y, 1 << 20)
    z.close(); os.replace(tmp, src)
print(f'ATM shapes: {n_osm} tram and bus shapes from OpenStreetMap routes, {n_stop} from their stops ({len(broken)} were broken)')

# trains: a GTFS of their own from the OpenStreetMap routes
TRAIN = re.compile(r'^(S\d+|R\d+|RE\d+|MXP\d*|XP\d*)$')
rows_r, rows_t, rows_s, seen = [], [], [], collections.Counter()
for r in R:
    ref = r['ref'].replace(' ', '')
    if r['route'] != 'train' or not TRAIN.match(ref): continue
    ref = re.sub(r'^RE(\d+)$', r'RE_\1', ref)
    if ref not in {x['route_id'] for x in rows_r}:
        col = r['colour'].lstrip('#') if re.fullmatch(r'#?[0-9A-Fa-f]{6}', r['colour'] or '') else ''
        rows_r.append({'route_id': ref, 'agency_id': 'osm', 'route_short_name': ref, 'route_long_name': r['name'] or ref, 'route_type': '2', 'route_color': col})
    sid = f"osm{r['id']}"; d = seen[ref] % 2; seen[ref] += 1
    rows_t.append({'route_id': ref, 'service_id': 'osm', 'trip_id': sid, 'direction_id': str(d), 'shape_id': sid})
    rows_s += [row(sid, i, la, lo) for i, (lo, la) in enumerate(r['line'])]
with zipfile.ZipFile(trains_zip, 'w', zipfile.ZIP_DEFLATED) as out:
    for name, rows in (('agency.txt', [{'agency_id': 'osm', 'agency_name': 'OpenStreetMap routes (ODbL)', 'agency_url': 'https://www.openstreetmap.org/copyright', 'agency_timezone': 'Europe/Rome'}]), ('routes.txt', rows_r), ('trips.txt', rows_t), ('shapes.txt', rows_s)):
        buf = io.StringIO(); w = csv.DictWriter(buf, list(rows[0].keys()) if rows else ['x']); w.writeheader(); w.writerows(rows); out.writestr(name, buf.getvalue())
print(f'trains: {len(rows_r)} lines, {len(rows_t)} routes from OpenStreetMap: ' + ' '.join(sorted(x['route_id'] for x in rows_r)))
