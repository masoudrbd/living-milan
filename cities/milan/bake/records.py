"""Give Milan's buildings a record:  records.py <G>/records <OUT>
Reads <OUT>/b/*.bin.gz (the baked buildings) and writes <OUT>/r/<tx>_<ty>.json.gz, <OUT>/r/meta.json and <OUT>/r/wiki.json.
The tiles themselves are not changed. A point is given to the smallest building whose box holds it.

  h [name, dating, style, architects, SIRBeC id, kind]   the Comune di Milano's list of architectural heritage
                                                         (Regione Lombardia's SIRBeC catalogue, CC BY 4.0)
  wk [Wikidata id, name, has an English article, has a picture]   a structure Wikidata (CC0) places in the building;
                                                         the article and picture are fetched when a card is opened
"""
import csv, glob, gzip, hashlib, io, json, os, re, struct, sys, time, urllib.request
import numpy as np
from geo import fwd, TILE

SRC, OUT = sys.argv[1], sys.argv[2]
log = lambda *a: print(time.strftime('%H:%M:%S'), *a, flush=True)
ARCH = 'https://dati.comune.milano.it/dataset/d251acbc-8292-45cf-b131-68f001348ebd/resource/be1c4b05-0fed-4c65-8dc6-64ec7b88c00d/download/ds585_architetture_nel_comune__u2tw-tgbu_final.csv'

def info(path):
    b = gzip.open(path).read(); assert b[:4] == b'LBT2', path
    n = struct.unpack_from('<I', b, 4)[0]; o, c, t, w = json.loads(b[8:8 + n])['s']['info']; rows = c // w; raw = np.frombuffer(b, 'u1', rows * w * 2, 8 + n + o).reshape(w, 2, rows)
    z = raw[:, 0].astype('i4') | (raw[:, 1].astype('i4') << 8); d = (z >> 1) ^ -(z & 1)
    return np.cumsum(d, axis=1).astype('i2').T          # [x0, n0, x1, n1, base, top, name], quarter metres from the tile's middle
BOX = {}
for f in sorted(glob.glob(f'{OUT}/b/*.bin.gz')):
    tx, ty = map(int, os.path.basename(f)[:-7].split('_')); I = info(f)
    if len(I): ox, on = tx * TILE + 500, ty * TILE + 500; BOX[tx, ty] = np.column_stack([ox + I[:, 0] / 4, on + I[:, 1] / 4, ox + I[:, 2] / 4, on + I[:, 3] / 4])
log('buildings', sum(len(v) for v in BOX.values()), 'in', len(BOX), 'tiles')

def place(lon, lat, pad=3.0):
    """(tile, index) of the smallest building whose box holds the point, or None."""
    x, n = (float(v[0]) for v in fwd(np.array([lon]), np.array([lat])))
    best = None
    for tx in (int(x // TILE) - 1, int(x // TILE), int(x // TILE) + 1):
        for ty in (int(n // TILE) - 1, int(n // TILE), int(n // TILE) + 1):
            B = BOX.get((tx, ty))
            if B is None: continue
            hit = np.flatnonzero((B[:, 0] - pad <= x) & (x <= B[:, 2] + pad) & (B[:, 1] - pad <= n) & (n <= B[:, 3] + pad))
            for i in hit:
                a = (B[i, 2] - B[i, 0]) * (B[i, 3] - B[i, 1])
                if best is None or a < best[0]: best = (a, (tx, ty), int(i))
    return best and best[1:]

REC = {}
# ---- the Comune's architectural heritage list
try:
    raw = urllib.request.urlopen(urllib.request.Request(ARCH, headers={'user-agent': 'open-data-client/1.0'}), timeout=120).read().decode('utf-8-sig')
    rows = list(csv.DictReader(io.StringIO(raw), delimiter=';'))
except Exception as e: rows = []; log('heritage list not fetched:', e)
clean = lambda s: re.sub(r'\s+', ' ', str(s or '')).strip()
nh = 0
for r in rows:
    try: lon, lat = float(r['COORDINATA_X']), float(r['COORDINATA_Y'])
    except (TypeError, ValueError): continue
    at = place(lon, lat)
    if not at: continue
    ref = re.search(r'(\d{4})[^;]*data di riferimento', r.get('DATAZIONE') or '') or re.search(r'\b(1[0-9]{3}|20[0-2][0-9])\b', r.get('DATAZIONE') or '')
    authors = '; '.join(a.strip() for a in clean(r.get('AUTORI')).split(';') if a.strip())
    h = [clean(r.get('DENOMINAZIONE')) or None, int(ref.group(1)) if ref else None, clean(r.get('STILE_SCUOLA')) or None, authors[:200] or None, clean(r.get('NUM_SCHEDA_SIRBEC')), clean(r.get('TIPO_ARCHITETTURA')) or None]
    rec = REC.setdefault(at, {})
    if sum(v is not None for v in h) > sum(v is not None for v in rec.get('h', [])): rec['h'] = h
    if h[1] and 'y' not in rec: rec['y'] = h[1]; rec['c'] = 1
    nh += 1
log('heritage', len(rows), 'listed,', nh, 'placed on a building')

# ---- Wikipedia (fetch_wiki.py): structures only
WIKI = {}
try: WK = [w for w in json.load(open(f'{SRC}/wikidata.json')) if w.get('b')]
except OSError: WK = []; log('no wikidata.json')
best = {}
for w in WK:
    at = place(w['lon'], w['lat'], 1.0)
    if not at: continue
    score = (2 if w.get('a') else 0) + (1 if w.get('i') else 0)
    if score > best.get(at, (0,))[0]: best[at] = (score, w)
for at, (_, w) in best.items():
    REC.setdefault(at, {})['wk'] = [w['q'], w.get('n') or w.get('a') or '', 1 if w.get('a') else 0, 1 if w.get('i') else 0]; WIKI[w['q']] = [w.get('a'), w.get('i')]
log('wikipedia', len(WK), 'structures,', len(WIKI), 'placed on a building')

os.makedirs(f'{OUT}/r', exist_ok=True)
for f in glob.glob(f'{OUT}/r/*'): os.remove(f)
H = hashlib.sha256(); by_tile = {}
for (t, i), r in REC.items(): by_tile.setdefault(t, {})[i] = r
for (tx, ty), d in sorted(by_tile.items()):
    recs, b = [], [-1] * len(BOX[tx, ty])
    for i, r in sorted(d.items()): b[i] = len(recs); recs.append(r)
    body = gzip.compress(json.dumps({'p': recs, 'b': b}, separators=(',', ':'), ensure_ascii=False).encode(), 9, mtime=0); H.update(body); open(f'{OUT}/r/{tx}_{ty}.json.gz', 'wb').write(body)
meta = {'v': H.hexdigest()[:10], 'built': time.strftime('%Y-%m-%d'), 'by': 'building',
        'sources': {'h': 'Comune di Milano, Patrimonio architettonico (Regione Lombardia SIRBeC), CC BY 4.0', 'y': 'Comune di Milano heritage list (dating of reference, approximate)'},
        'links': {'h': 'https://www.lombardiabeniculturali.it/architetture/schede/{id}/'}}
json.dump(meta, open(f'{OUT}/r/meta.json', 'w'), separators=(',', ':'))
json.dump(WIKI, open(f'{OUT}/r/wiki.json', 'w'), separators=(',', ':'), ensure_ascii=False)
log('records for', sum(len(d) for d in by_tile.values()), 'buildings in', len(by_tile), 'tiles; version', meta['v'])
