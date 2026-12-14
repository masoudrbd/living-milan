"""Measured building heights for Milan:  heights.py <out heights.geojson>

The Comune di Milano's open "Tetti verdi potenziali" layer (dati.comune.milano.it, CC BY 4.0) is cut from the city's
topographic database (DBT): one polygon per flat roof, with UN_VOL_AV, the height of that volume unit in metres above
ground. About 53,000 roofs, towers included. They are written as height hints for the bake (tools/bake/bake.py), which
uses them where OpenStreetMap tags no height. The DBT itself (gisportal.comune.milano.it) refused downloads from here.
"""
import json, re, sys, urllib.request

URL = 'https://dati.comune.milano.it/dataset/43414fd3-fa2e-46f0-98f8-85916d635829/resource/cc81b313-e02d-4ad9-9f6f-b0e3df3bf517/download/ds1446_tetti_verdi_potenziali.geojson'
out = sys.argv[1]
raw = urllib.request.urlopen(urllib.request.Request(URL, headers={'user-agent': 'open-data-client/1.0'}), timeout=300).read().decode('utf-8')
raw = re.sub(r',\s*}', '}', raw)  # the file has a trailing comma after each feature's last property
def flat(c): return [flat(x) for x in c] if isinstance(c[0], list) else c[:2]
fs = []
for f in json.loads(raw)['features']:
    h = (f.get('properties') or {}).get('UN_VOL_AV'); g = f.get('geometry')
    if not g or not isinstance(h, (int, float)) or not (1.5 < h < 400): continue
    fs.append({'type': 'Feature', 'properties': {'h': round(h, 2)}, 'geometry': {'type': g['type'], 'coordinates': flat(g['coordinates'])}})
json.dump({'type': 'FeatureCollection', 'features': fs}, open(out, 'w'), separators=(',', ':'))
print('Comune di Milano roof heights:', len(fs), 'roofs, tallest', max(f['properties']['h'] for f in fs), 'm')
