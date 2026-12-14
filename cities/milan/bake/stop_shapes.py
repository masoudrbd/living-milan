"""Mend ATM's GTFS: rebuild broken tram shapes from stop positions.  stop_shapes.py <gtfs.zip>

ATM's GTFS (published by AMAT for the Comune di Milano) has shapes whose points all lie near 0°N 4°W for every tram and
bus line; only the metro's are right. For each tram (route_type 0) shape that is broken, the stops of one trip using it,
in order, become the shape. Straight lines between stops a few hundred metres apart follow the streets closely enough
for the map. Shapes that are already right are kept, so running this twice changes nothing.
"""
import collections, csv, io, os, shutil, sys, zipfile

src = sys.argv[1]
z = zipfile.ZipFile(src)
rd = lambda f: csv.DictReader(io.TextIOWrapper(z.open(f), 'utf-8-sig'))
ok = lambda la, lo: abs(la) > 1 and abs(lo) > 1

shapes = collections.defaultdict(list)
for r in rd('shapes.txt'): shapes[r['shape_id']].append(r)
broken = {s for s, v in shapes.items() if not any(ok(float(r['shape_pt_lat']), float(r['shape_pt_lon'])) for r in v)}
tram = {r['route_id'] for r in rd('routes.txt') if r.get('route_type') == '0'}
trip_of = {}
for t in rd('trips.txt'):
    s = t.get('shape_id')
    if s in broken and t['route_id'] in tram and s not in trip_of: trip_of[s] = t['trip_id']
if not trip_of:
    print('ATM shapes: nothing to mend'); sys.exit(0)

want = set(trip_of.values()); calls = collections.defaultdict(list)
for r in rd('stop_times.txt'):
    if r['trip_id'] in want: calls[r['trip_id']].append((int(r['stop_sequence']), r['stop_id']))
stops = {r['stop_id']: (r['stop_lat'], r['stop_lon']) for r in rd('stops.txt')}

mended = 0
for s, trip in trip_of.items():
    seq = [stops[sid] for _, sid in sorted(calls.get(trip, [])) if sid in stops]
    if len(seq) < 2: continue
    shapes[s] = [{'shape_id': s, 'shape_pt_lat': la, 'shape_pt_lon': lo, 'shape_pt_sequence': str(i + 1), 'shape_dist_traveled': ''} for i, (la, lo) in enumerate(seq)]
    mended += 1

tmp = src + '.mend'
with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as out:
    for info in z.infolist():
        if info.filename == 'shapes.txt':
            buf = io.StringIO(); w = csv.DictWriter(buf, ['shape_id', 'shape_pt_lat', 'shape_pt_lon', 'shape_pt_sequence', 'shape_dist_traveled'], extrasaction='ignore')
            w.writeheader()
            for v in shapes.values(): w.writerows(v)
            out.writestr('shapes.txt', buf.getvalue())
        else:
            with z.open(info) as a, out.open(info.filename, 'w') as b: shutil.copyfileobj(a, b, 1 << 20)
z.close(); os.replace(tmp, src)
print(f'ATM shapes: {mended} tram shapes rebuilt from their stops ({len(broken)} broken in all)')
