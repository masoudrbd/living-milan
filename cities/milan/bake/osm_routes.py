"""Public transport routes from OpenStreetMap, as lines:  osm_routes.py <region.osm.pbf> <out.json> <south,west,north,east>

Reads route relations (tram, bus, trolleybus, train, subway, light_rail) and joins their ways, in member order, into
lines. Writes {"routes": [{"id", "route", "ref", "name", "colour", "from", "to", "line": [[lon, lat], ...]}]} for the
routes that touch the bounds. Used by cities/milan/bake/stop_shapes.py to give ATM's trams and buses their real
tracks and streets, and to draw the suburban and regional trains. OpenStreetMap data, ODbL.
"""
import json, math, sys
import osmium

src, out, bb = sys.argv[1], sys.argv[2], [float(v) for v in sys.argv[3].split(',')]
S, W, N, E = bb; pad = 0.05
KINDS = {'tram', 'bus', 'trolleybus', 'train', 'subway', 'light_rail'}

class Rels(osmium.SimpleHandler):
    def __init__(s): super().__init__(); s.rels = []; s.ways = set()
    def relation(s, r):
        t = r.tags
        if t.get('type') != 'route' or t.get('route') not in KINDS: return
        ws = [m.ref for m in r.members if m.type == 'w' and m.role in ('', 'forward', 'backward', 'main')]
        if not ws: return
        s.rels.append(dict(id=r.id, route=t.get('route'), ref=t.get('ref', ''), name=t.get('name', ''), colour=t.get('colour', ''), **{'from': t.get('from', ''), 'to': t.get('to', '')}, ways=ws))
        s.ways.update(ws)

class Ways(osmium.SimpleHandler):
    def __init__(s, want): super().__init__(); s.want = want; s.geo = {}
    def way(s, w):
        if w.id not in s.want: return
        try: s.geo[w.id] = [(n.lon, n.lat) for n in w.nodes]
        except osmium.InvalidLocationError: pass

r = Rels(); r.apply_file(src)
print('route relations', len(r.rels), 'ways', len(r.ways), flush=True)
w = Ways(r.ways); w.apply_file(src, locations=True, idx='flex_mem')

def d2(a, b): return (a[0] - b[0]) ** 2 + ((a[1] - b[1]) * 1.42) ** 2
def chain(parts):
    """Join ways in member order, turning each to meet the last; a gap starts a new piece, the longest piece wins."""
    pieces, cur = [], []
    for p in parts:
        if not cur: cur = list(p); continue
        e = cur[-1]
        if len(cur) == len(parts[0]) and min(d2(cur[0], p[0]), d2(cur[0], p[-1])) < min(d2(e, p[0]), d2(e, p[-1])): cur.reverse(); e = cur[-1]
        if d2(e, p[0]) <= d2(e, p[-1]): q = p
        else: q = p[::-1]
        if d2(e, q[0]) > (0.002 ** 2): pieces.append(cur); cur = list(q)
        else: cur += q[1:]
    if cur: pieces.append(cur)
    def length(c): return sum(math.sqrt(d2(c[i], c[i + 1])) for i in range(len(c) - 1))
    return max(pieces, key=length) if pieces else []

res = []
for rel in r.rels:
    parts = [w.geo[i] for i in rel['ways'] if i in w.geo and len(w.geo[i]) > 1]
    if not parts: continue
    line = chain(parts)
    if len(line) < 2: continue
    if not any(S - pad < la < N + pad and W - pad < lo < E + pad for lo, la in line): continue
    rel.pop('ways'); rel['line'] = [[round(lo, 6), round(la, 6)] for lo, la in line]; res.append(rel)
json.dump(dict(routes=res), open(out, 'w'), separators=(',', ':'))
by = {}
for x in res: by[x['route']] = by.get(x['route'], 0) + 1
print('routes in the area', len(res), by, flush=True)
