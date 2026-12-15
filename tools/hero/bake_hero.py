"""Bake the data for the Living Milan project-page hero (masoudbanafsheh.com): three stacked layers of one city.
  L1 streets   -> lm-hero-streets.webp  (R = roads, G = water, B = parks/green), rasterised from the far ground tiles f/
  L2 buildings -> grid of max height + footprint cover per 125 m cell, from the building records in b/ (info section)
  L3 transit   -> metro and tram geometry from shapes.json; metro interchanges found where lines meet
Usage: python3 tools/hero/bake_hero.py <city dir: web/public/city> <out dir>
Window: 15 x 13 km centred on the Duomo. Units in the JSON: decametres (x east, y north)."""
import sys, os, json, base64, numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(__file__)); from lbt import load
C, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
X0, X1, N0, N1 = -7500, 7500, -6500, 6500
meta = json.load(open(C + '/meta.json'))
# ---- L1 streets: rasterise far ground triangles
PX = 12.5; TW, TH = int((X1 - X0) / PX), int((N1 - N0) / PX)
lay = {k: Image.new('L', (TW * 2, TH * 2), 0) for k in 'rgb'}; dr = {k: ImageDraw.Draw(v) for k, v in lay.items()}
MV = {30: ('r', 150), 31: ('r', 215), 32: ('r', 255), 39: ('r', 150), 35: ('r', 90), 37: ('g', 255), 1: ('b', 200), 2: ('b', 200), 3: ('b', 150), 5: ('b', 120), 4: ('b', 110), 6: ('b', 110)}
for tx, ty in meta['tiles']['f']:
    ox, on = tx * 4000 + 2000, ty * 4000 + 2000
    if ox + 2000 < X0 or ox - 2000 > X1 or on + 2000 < N0 or on - 2000 > N1: continue
    h, S = load(f'{C}/f/{tx}_{ty}.bin.gz')
    for pre in 'ow':
        if pre + 'p' not in S: continue
        p, a, idx = S[pre + 'p'].astype('f8'), S[pre + 'a'], S[pre + 'i'].astype('i8').reshape(-1, 3)
        x = p[:, 0] / 16 + ox; n = -p[:, 2] / 16 + on
        u = (x - X0) / PX * 2; v = (N1 - n) / PX * 2; mat = a[:, 0]
        for t in idx:
            m = int(mat[t[0]])
            if m not in MV: continue
            ch, val = MV[m]; dr[ch].polygon([(u[k], v[k]) for k in t], fill=val)
img = Image.merge('RGB', [lay[k].resize((TW, TH), Image.LANCZOS) for k in 'rgb'])
img.save(OUT + '/lm-hero-streets.webp', 'WEBP', quality=82, method=6)
# ---- L2 buildings: 125 m grid
G = 125; GW, GH = int((X1 - X0) / G), int((N1 - N0) / G)
hmax = np.zeros((GH, GW)); cov = np.zeros((GH, GW)); nb = 0
for tx, ty in meta['tiles']['b']:
    ox, on = tx * 1000 + 500, ty * 1000 + 500
    if ox + 500 < X0 or ox - 500 > X1 or on + 500 < N0 or on - 500 > N1: continue
    h, S = load(f'{C}/b/{tx}_{ty}.bin.gz'); I = S['info'].astype('f8') / 4
    x0, n0, x1, n1, z0, z1 = I[:, 0] + ox, I[:, 1] + on, I[:, 2] + ox, I[:, 3] + on, I[:, 4], I[:, 5]
    cx, cn = (x0 + x1) / 2, (n0 + n1) / 2; ok = (cx > X0) & (cx < X1) & (cn > N0) & (cn < N1)
    gi = ((cx[ok] - X0) // G).astype(int); gj = ((N1 - cn[ok]) // G).astype(int)
    np.maximum.at(hmax, (gj, gi), (z1 - z0)[ok]); np.add.at(cov, (gj, gi), ((x1 - x0) * (n1 - n0))[ok] * .72); nb += int(ok.sum())
cov = np.clip(cov / (G * G), 0, 1)
H8 = np.clip(np.round(hmax), 0, 255).astype('u1'); C8 = np.clip(np.round(cov * 255), 0, 255).astype('u1')
# ---- L3 transit
sh = json.load(open(C + '/shapes.json'))['rail']
COL = {'M1': '#ee1c25', 'M2': '#00a650', 'M3': '#fcbe00', 'M4': '#0072bc', 'M5': '#9b5ba5'}
def simp(pts, tol=35.0):
    if len(pts) < 3: return pts
    a, b = pts[0], pts[-1]; d = b - a; L = np.hypot(*d) or 1
    e = np.abs(d[0] * (pts[:, 1] - a[1]) - d[1] * (pts[:, 0] - a[0])) / L; k = int(np.argmax(e))
    if e[k] < tol: return np.array([a, b])
    return np.concatenate([simp(pts[:k + 1], tol)[:-1], simp(pts[k:], tol)])
def inside(q): return (q[:, 0] > X0) & (q[:, 0] < X1) & (q[:, 1] > N0) & (q[:, 1] < N1)
lines = []; seen = set()
for k, v in sh.items():
    kind = 'm' if v['type'] == 'subway' else 't' if v['type'] == 'lightrail' else None
    if not kind: continue
    for L in v['lines']:
        q = np.array(L, 'f8').reshape(-1, 4)[:, :2] * [1, -1]
        m = inside(q); runs = []; cur = []
        for i in range(len(q)):
            if m[i]: cur.append(q[i])
            elif cur: runs.append(cur); cur = []
        if cur: runs.append(cur)
        for r in runs:
            if len(r) < 2: continue
            s = simp(np.array(r), 25.0 if kind == 'm' else 40.0); key = (k, tuple(np.round(s[0] / 50).astype(int)), tuple(np.round(s[-1] / 50).astype(int)))
            if key in seen: continue
            seen.add(key); lines.append({'k': k, 't': kind, 'c': COL.get(k, '#f28c28'), 'p': np.round(s / 10).astype(int).reshape(-1).tolist()})
# interchanges: points where two different metro lines pass within 150 m
met = [(l['k'], np.array(l['p'], 'f8').reshape(-1, 2) * 10) for l in lines if l['t'] == 'm']
def dens(p, step=40):
    o = [p[0]]
    for a, b in zip(p[:-1], p[1:]):
        n = max(1, int(np.hypot(*(b - a)) / step)); o += [a + (b - a) * t for t in np.arange(1, n + 1) / n]
    return np.array(o)
D = [(k, dens(p)) for k, p in met]; hits = []
for i in range(len(D)):
    for j in range(i + 1, len(D)):
        if D[i][0] == D[j][0]: continue
        A, B = D[i][1], D[j][1]; d = np.hypot(A[:, None, 0] - B[None, :, 0], A[:, None, 1] - B[None, :, 1])
        ii, jj = np.where(d < 150)
        for a, b in zip(ii, jj): hits.append((A[a] + B[b]) / 2)
st = []
for h in hits:
    if all(np.hypot(*(h - s)) > 450 for s in st): st.append(h)
data = {'v': 1, 'win': [X0 / 10, X1 / 10, N0 / 10, N1 / 10], 'grid': {'g': G / 10, 'w': GW, 'h': GH, 'hgt': base64.b64encode(H8.tobytes()).decode(), 'cov': base64.b64encode(C8.tobytes()).decode()},
        'lines': lines, 'stations': np.round(np.array(st) / 10).astype(int).reshape(-1).tolist(), 'buildings': nb, 'built': meta.get('built'), 'city': meta.get('v')}
json.dump(data, open(OUT + '/lm-hero.json', 'w'), separators=(',', ':'))
print('buildings', nb, 'cells', int((H8 > 0).sum()), 'lines', len(lines), 'metro', len(met), 'stations', len(st), 'json', os.path.getsize(OUT + '/lm-hero.json'), 'webp', os.path.getsize(OUT + '/lm-hero-streets.webp'))
