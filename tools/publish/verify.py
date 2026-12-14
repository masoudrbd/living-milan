#!/usr/bin/env python3
"""Check what is live on the site against the bundle, over HTTPS. Exit 1 if anything is missing, short, wrong or not gzip-encoded.
Every file except the baked tiles is checked (status 200, length, and the exact bytes when under 3 MB);
tiles (city/<kind>/*.gz) are sampled: SAMPLE of them, spread evenly and shifted by --seed, fetched through the extension-less URL
the app uses, which must come back 200 with Content-Encoding: gzip and the same bytes as the .gz file."""
import argparse, hashlib, os, sys, time, urllib.request, urllib.error, concurrent.futures as cf

ap = argparse.ArgumentParser()
ap.add_argument('--mode', default='preview', choices=['preview', 'production'])
ap.add_argument('--bundle', default='bundle'); ap.add_argument('--sample', type=int, default=200)
ap.add_argument('--seed', type=int, default=int(time.time() // 3600)); ap.add_argument('--report', default='verify-report.md')
ap.add_argument('--site', default=os.environ.get('SITE_URL', 'https://masoudbanafsheh.com'))
a = ap.parse_args()
MAP = {'preview': [('app-living-milan', '/wp-content/living-milan/'), ('preview-living-milan', '/wp-content/preview-living-milan/')], 'production': [('stage', '/')]}[a.mode]
UA = {'User-Agent': 'living-milan-publish-verify/1', 'Accept-Encoding': 'identity'}

def get(url, headers=None, head=False, tries=5):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={**UA, **(headers or {})}, method='HEAD' if head else 'GET')
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.status, dict((k.lower(), v) for k, v in r.getheaders()), (b'' if head else r.read())
        except urllib.error.HTTPError as e:
            last = e.code
            if e.code in (404, 403) and i >= 1: return e.code, {}, b''
            if e.code not in (404, 403, 429, 500, 502, 503, 504): return e.code, {}, b''
        except Exception as e:
            last = repr(e)[:80]
        time.sleep(min(2 ** (i + 1), 30))
    return last if isinstance(last, int) else 0, {}, b''

files = []
for src, prefix in MAP:
    root = os.path.join(a.bundle, src)
    for d, _, fs in os.walk(root):
        for f in fs:
            if f.startswith('.'): continue
            p = os.path.join(d, f); rel = os.path.relpath(p, root).replace(os.sep, '/')
            files.append((p, prefix + rel, rel, os.path.getsize(p)))
files.sort(key=lambda x: x[1])
def is_tile(rel, p): return rel.startswith('city/') and rel.count('/') >= 2 and rel.endswith('.gz') and not os.path.exists(p[:-3])
tiles = [f for f in files if is_tile(f[2], f[0])]; plain = [f for f in files if f not in set(tiles)]
step = max(1, len(tiles) // max(1, a.sample)); picked = [tiles[(i * step + a.seed) % len(tiles)] for i in range(min(a.sample, len(tiles)))] if tiles else []
bad = []; ok = 0; run = os.environ.get('GITHUB_RUN_ID', str(int(time.time())))

def check_plain(f):
    p, url, rel, size = f
    st, h, body = get(a.site + url + '?v=' + run, head=size > 3_000_000)
    if st != 200: return f'{url}: HTTP {st}'
    n = len(body) if body else int(h.get('content-length', -1))
    if n != size: return f'{url}: {n} bytes, expected {size}'
    if body and hashlib.sha256(body).digest() != hashlib.sha256(open(p, 'rb').read()).digest(): return f'{url}: content differs'
    if rel.endswith('.html') and 'text/html' not in h.get('content-type', ''): return f'{url}: content-type {h.get("content-type")}'
    return None
def check_tile(f):
    p, url, rel, size = f
    st, h, body = get(a.site + url[:-3] + '?v=' + run, headers={'Accept-Encoding': 'gzip'})
    if st != 200: return f'{url[:-3]}: HTTP {st}'
    if h.get('content-encoding', '').lower() != 'gzip': return f'{url[:-3]}: content-encoding {h.get("content-encoding")!r}, expected gzip'
    if hashlib.sha256(body).digest() != hashlib.sha256(open(p, 'rb').read()).digest(): return f'{url[:-3]}: content differs'
    return None
jobs = [(check_plain, f) for f in plain] + [(check_tile, f) for f in picked]
with cf.ThreadPoolExecutor(8) as ex:
    for res in ex.map(lambda j: j[0](j[1]), jobs):
        if res: bad.append(res)
        else: ok += 1
lines = [f'### Verification ({a.mode}) against {a.site}', '', f'- files checked in full: {len(plain)}', f'- tiles sampled: {len(picked)} of {len(tiles)} (seed {a.seed})', f'- passed: {ok} of {len(jobs)}', f'- failed: {len(bad)}', '']
if bad: lines += ['Failures (first 30):', ''] + [f'- {b}' for b in bad[:30]]
open(a.report, 'w').write('\n'.join(lines) + '\n'); print('\n'.join(lines))
sys.exit(1 if bad else 0)
