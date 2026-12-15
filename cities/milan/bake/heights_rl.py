"""Measured building heights from Regione Lombardia for the full-detail areas outside the Comune di Milano:
  heights_rl.py <out heights_rl.geojson> <bake.json>

The Region's topographic database (DBGT, Geoportale della Lombardia, CC BY 4.0) has one polygon per volume unit with
UN_VOL_AV, its height in metres above ground. It is served by the Region's ArcGIS MapServer (BaseMap/DBGT_Tema0201_Edificato,
layer 0, 2000 features a page). The whole bake area holds about 1.2 million units, far too many to page through, so only the
boxes in bake.json "rlHeights" ([south, west, north, east], Pavia's centre) are fetched: about 16,000 units in 9 requests.
The bake uses them, like the Comune's roofs, where OpenStreetMap tags no height."""
import json, sys, time, urllib.parse, urllib.request

out, cfg = sys.argv[1], json.load(open(sys.argv[2], encoding='utf8'))
URL = 'https://www.cartografia.servizirl.it/arcgis5/rest/services/BaseMap/DBGT_Tema0201_Edificato/MapServer/0/query'
PAGE, MAX_PAGES = 2000, 60
def flat(c): return [flat(x) for x in c] if isinstance(c[0], list) else c[:2]
def page(b, off):
    q = dict(where='1=1', geometry=f'{b[1]},{b[0]},{b[3]},{b[2]}', geometryType='esriGeometryEnvelope', inSR='4326', spatialRel='esriSpatialRelIntersects',
             outFields='UN_VOL_AV', outSR='4326', orderByFields='OBJECTID', resultOffset=str(off), resultRecordCount=str(PAGE), f='geojson')
    for a in range(4):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(URL + '?' + urllib.parse.urlencode(q), headers={'user-agent': 'open-data-client/1.0'}), timeout=120).read())
        except Exception as e:
            if a == 3: raise
            time.sleep(5 * 2 ** a)
fs = []
for b in cfg.get('rlHeights') or []:
    for p in range(MAX_PAGES):
        d = page(b, p * PAGE); got = d.get('features') or []
        for f in got:
            h = (f.get('properties') or {}).get('UN_VOL_AV'); g = f.get('geometry')
            if not g or not isinstance(h, (int, float)) or not (1.5 < h < 400): continue
            fs.append({'type': 'Feature', 'properties': {'h': round(h, 2)}, 'geometry': {'type': g['type'], 'coordinates': flat(g['coordinates'])}})
        if len(got) < PAGE and not d.get('properties', {}).get('exceededTransferLimit'): break
json.dump({'type': 'FeatureCollection', 'features': fs}, open(out, 'w'), separators=(',', ':'))
print('Regione Lombardia DBGT heights:', len(fs), 'volume units', ('tallest %s m' % max(f['properties']['h'] for f in fs)) if fs else '')
