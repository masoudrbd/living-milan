#!/usr/bin/env python3
"""Check the uploaded snapshot over HTTPS: the live manifest.json must be the one just generated (or newer), or with
--max-age no older than that many minutes, and every file it lists must come back whole: name.json served from
name.json.gz with Content-Encoding: gzip, the unpacked bytes matching the manifest's sha256. Writes a markdown report.
Exit 1 on any failure. Each request is retried with backoff."""
import argparse, gzip, hashlib, json, sys, time, urllib.request

ap = argparse.ArgumentParser()
ap.add_argument('--base', default='https://masoudbanafsheh.com/wp-content/living-milan/data/')
ap.add_argument('--local', help='the manifest.json just generated; the live one must match it (or be newer)')
ap.add_argument('--max-age', type=float, help='minutes: fail if the live snapshot is older')
ap.add_argument('--report', default='snapshot-report.md')
a = ap.parse_args()

def get(url, tries=5):
    wait, last = 5, None
    for i in range(tries):
        try:
            req = urllib.request.Request(url + ('&' if '?' in url else '?') + 'nocache=%d' % (time.time() * 1000), headers={'User-Agent': 'living-milan-snapshot-check', 'Accept-Encoding': 'gzip', 'Cache-Control': 'no-cache'})
            with urllib.request.urlopen(req, timeout=30) as r:
                body = r.read(); enc = r.headers.get('Content-Encoding', '')
                return r.status, enc, (gzip.decompress(body) if enc == 'gzip' else body)
        except Exception as e:
            last = e
            if i < tries - 1: time.sleep(wait); wait *= 2
    raise last

lines, ok = [], True
def check(cond, msg):
    global ok
    lines.append(('- ok: ' if cond else '- **FAIL**: ') + msg); ok = ok and cond

mine = json.load(open(a.local)) if a.local else None
try:
    _, _, raw = get(a.base + 'manifest.json'); live = json.loads(raw)
except Exception as e:
    live = None; check(False, 'manifest.json could not be read: %s' % e)
if live:
    age = (time.time() * 1000 - live['generated']) / 60000
    lines.append('- live snapshot generated %s (%.0f min ago): %s/%s sources ok, %s entities, %s events, schedule %s trips' % (live['generatedIso'], age, live['totals']['sourcesOk'], live['totals']['sources'], live['totals']['entities'], live['totals']['events'], (live.get('schedule') or {}).get('trips', 0)))
    if mine: check(live['generated'] >= mine['generated'], "live manifest is this run's (or newer)")
    if a.max_age is not None: check(age <= a.max_age, 'snapshot age %.0f min (limit %.0f)' % (age, a.max_age))
    for name, f in sorted(live.get('files', {}).items()):
        try:
            st, enc, body = get(a.base + name)
            good = enc == 'gzip' and hashlib.sha256(body).hexdigest() == f['sha256']
            check(good, '%s (%d bytes, Content-Encoding %s)' % (name, len(body), enc or 'none'))
        except Exception as e:
            check(False, '%s: %s' % (name, e))
open(a.report, 'w').write('### Snapshot check\n\n' + '\n'.join(lines) + '\n')
print('\n'.join(lines))
sys.exit(0 if ok else 1)
