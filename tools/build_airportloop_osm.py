"""Builds assets/airportloop_osm.js: buildings, woods, single trees and hedges/walls around the AirportLoop road.

Source: OpenStreetMap (c) OpenStreetMap contributors, ODbL, via the Overpass API.
Run after build_airportloop.py, from the project folder:
  python3 tools/build_airportloop_osm.py [cache_dir]          (default ./osm-cache-airportloop)
If cache_dir holds no .json, the Overpass query is run first and saved there; delete the folder to refetch.
Needs: pyproj (and internet access for the fetch).
"""
import base64, glob, json, math, os, sys, time, urllib.parse, urllib.request
from pyproj import Transformer

SRC = sys.argv[1] if len(sys.argv) > 1 else 'osm-cache-airportloop'
COURSE_JS, OUT = 'assets/airportloop.js', 'assets/airportloop_osm.js'
txt = open(COURSE_JS).read()
course = json.loads(txt[txt.index('.airportloop = ') + len('.airportloop = '):].rstrip().rstrip(';'))
cE, cN = course['origin']; SIZE, CELLS = course['size'], course['cells']; HALF = SIZE / 2
road = [(p[0], p[2]) for p in course['road']]
to_nz = Transformer.from_crs(4326, 2193, always_xy=True); from_nz = Transformer.from_crs(2193, 4326, always_xy=True)

def local(lat, lon):
    E, N = to_nz.transform(lon, lat); return (E - cE, -(N - cN))

# ---- fetch: 3 x 3 tiles, saved one by one so a rerun resumes; retries across mirrors when Overpass is busy
MIRRORS = ('https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter')
TILES = 3
os.makedirs(SRC, exist_ok=True)
if not [f for f in glob.glob(os.path.join(SRC, '*.json')) if not os.path.basename(f).startswith('tile_')]:   # a hand-supplied cache skips the fetch
    (w, s), (e, n) = from_nz.transform(cE - HALF, cN - HALF), from_nz.transform(cE + HALF, cN + HALF)
    S0, N0, W0, E0 = min(s, n), max(s, n), min(w, e), max(w, e)
    for i in range(TILES):
        for j in range(TILES):
            fn = os.path.join(SRC, 'tile_%d_%d.json' % (i, j))
            if os.path.exists(fn): continue
            bb = '%.6f,%.6f,%.6f,%.6f' % (S0 + (N0 - S0) * i / TILES, W0 + (E0 - W0) * j / TILES, S0 + (N0 - S0) * (i + 1) / TILES, W0 + (E0 - W0) * (j + 1) / TILES)
            q = ('[out:json][timeout:90];(way["building"](%s);way["natural"="wood"](%s);way["landuse"="forest"](%s);relation["natural"="wood"](%s);'
                 'relation["landuse"="forest"](%s);way["barrier"~"^(hedge|wall|retaining_wall)$"](%s);node["natural"="tree"](%s););out geom;') % ((bb,) * 7)
            for attempt in range(8):
                host = MIRRORS[0] if attempt % 2 == 0 else MIRRORS[1 + attempt // 2 % 2]       # the main server is the one that answers; the others are fallbacks
                try:
                    req = urllib.request.Request(host, data=urllib.parse.urlencode({'data': q}).encode(), headers={'User-Agent': 'MyGoldenHourRide-build/1.0'})
                    data = urllib.request.urlopen(req, timeout=150).read()
                    js = json.loads(data)
                    if 'elements' not in js: raise ValueError('no elements in reply: ' + str(js.get('remark', ''))[:120])
                    open(fn, 'wb').write(data)
                    print('tile %d,%d: %d elements, %d KB (%s)' % (i, j, len(js['elements']), len(data) // 1024, host.split('/')[2])); break
                except Exception as ex:
                    print('  tile %d,%d attempt %d on %s failed: %s' % (i, j, attempt + 1, host.split('/')[2], str(ex)[:120])); time.sleep(min(60, 10 * (attempt + 1)))
            else:
                sys.exit('tile %d,%d failed on every attempt; rerun to resume from the tiles already saved' % (i, j))
            time.sleep(2)

# ---- build (same rules as the Leckhampton script)
def road_dist(x, z):
    return math.sqrt(min((px - x) ** 2 + (pz - z) ** 2 for px, pz in road))

els = {}
for f in glob.glob(os.path.join(SRC, '*.json')):
    for e in json.load(open(f)).get('elements', []):
        els[(e['type'], e['id'])] = e
print('elements:', len(els))
ring = lambda geom: [local(p['lat'], p['lon']) for p in geom]
inside = lambda x, z, m=0: abs(x) < HALF - m and abs(z) < HALF - m

def best_box(pts):                       # smallest rectangle around a footprint, trying each wall's direction
    best = None
    for (x1, z1), (x2, z2) in zip(pts, pts[1:]):
        L = math.hypot(x2 - x1, z2 - z1)
        if L < 0.5: continue
        ux, uz = (x2 - x1) / L, (z2 - z1) / L
        us = [x * ux + z * uz for x, z in pts]; vs = [-x * uz + z * ux for x, z in pts]
        w, d = max(us) - min(us), max(vs) - min(vs)
        if best is None or w * d < best[0]:
            cu, cv = (max(us) + min(us)) / 2, (max(vs) + min(vs)) / 2
            best = (w * d, cu * ux - cv * uz, cu * uz + cv * ux, w, d, math.atan2(uz, ux))
    return best

def height(t):
    try: return max(2.5, float(str(t.get('height', '')).replace('m', '').strip()))
    except ValueError: pass
    try: return max(2.5, float(t['building:levels']) * 3)
    except (KeyError, ValueError): pass
    b = t.get('building')
    if b in ('hangar', 'industrial', 'warehouse', 'commercial', 'retail'): return 8
    if b == 'church' or t.get('amenity') == 'place_of_worship': return 13
    if b in ('garage', 'garages', 'shed', 'hut', 'carport', 'roof', 'greenhouse'): return 2.6
    return 5.6

buildings, woods, holes, trees, lines = [], [], [], [], []
for e in els.values():
    t = e.get('tags', {})
    if e['type'] == 'node':
        if t.get('natural') == 'tree':
            x, z = local(e['lat'], e['lon'])
            if inside(x, z, 20) and road_dist(x, z) > 4.5: trees.append([round(x, 1), round(z, 1)])
        continue
    if e['type'] == 'way' and 'geometry' in e:
        pts = ring(e['geometry'])
        if t.get('building') and len(pts) >= 4:
            b = best_box(pts)
            if not b: continue
            _, x, z, w, d, ang = b
            if w < d: w, d, ang = d, w, ang + math.pi / 2
            if not inside(x, z, 40) or w > 140 or w < 2 or d < 2: continue
            rd = road_dist(x, z)
            if rd > 700 or rd < d / 2 + 4.5: continue          # skip what you'd never see, and anything overlapping the road
            h = height(t); small = h < 3.5
            buildings.append([round(x, 1), round(z, 1), round(w, 1), round(d, 1), round(ang, 3), round(h, 1), 0 if (small or d > 14) else 1])
        elif t.get('natural') == 'wood' or t.get('landuse') == 'forest':
            if len(pts) >= 4: woods.append(pts)
        elif t.get('barrier') in ('hedge', 'wall', 'retaining_wall'):
            kind = 0 if t['barrier'] == 'hedge' else 1
            for (x1, z1), (x2, z2) in zip(pts, pts[1:]):
                L = math.hypot(x2 - x1, z2 - z1); n = max(1, math.ceil(L / 6))
                for k in range(n):
                    ax, az = x1 + (x2 - x1) * k / n, z1 + (z2 - z1) * k / n; bx, bz = x1 + (x2 - x1) * (k + 1) / n, z1 + (z2 - z1) * (k + 1) / n
                    mx, mz = (ax + bx) / 2, (az + bz) / 2
                    if inside(mx, mz, 20) and 4.4 < road_dist(mx, mz) < 400: lines.append([round(ax, 1), round(az, 1), round(bx, 1), round(bz, 1), kind])
    elif e['type'] == 'relation' and (t.get('natural') == 'wood' or t.get('landuse') == 'forest'):
        for m in e.get('members', []):
            if m.get('type') == 'way' and 'geometry' in m and len(m['geometry']) >= 3:
                (holes if m.get('role') == 'inner' else woods).append(ring(m['geometry']))

# woodland as a grid matching the terrain's vertices
W = CELLS + 1; mask = bytearray(W * W)
def fill(poly, val):
    if poly[0] != poly[-1]: poly = poly + [poly[0]]
    zs = [p[1] for p in poly]
    for iz in range(max(0, math.ceil((min(zs) + HALF) / SIZE * CELLS)), min(CELLS, math.floor((max(zs) + HALF) / SIZE * CELLS)) + 1):
        z = -HALF + iz * SIZE / CELLS; xs = []
        for (x1, z1), (x2, z2) in zip(poly, poly[1:]):
            if (z1 <= z < z2) or (z2 <= z < z1): xs.append(x1 + (z - z1) / (z2 - z1) * (x2 - x1))
        xs.sort()
        for a, b in zip(xs[::2], xs[1::2]):
            for ix in range(max(0, math.ceil((a + HALF) / SIZE * CELLS)), min(CELLS, math.floor((b + HALF) / SIZE * CELLS)) + 1): mask[iz * W + ix] = val
for p in woods: fill(p, 1)
for p in holes: fill(p, 0)
bits = bytearray((len(mask) + 7) // 8)
for i, v in enumerate(mask):
    if v: bits[i >> 3] |= 1 << (i & 7)
print('buildings %d, single trees %d, hedge/wall pieces %d (hedge %d), woodland %.2f km2' % (len(buildings), len(trees), len(lines), sum(1 for l in lines if l[4] == 0), sum(mask) * (SIZE / CELLS) ** 2 / 1e6))
out = {'buildings': buildings, 'trees': trees, 'lines': lines, 'woods': base64.b64encode(bytes(bits)).decode(), 'credit': 'Buildings, woods and hedges (c) OpenStreetMap contributors.'}
open(OUT, 'w').write('window.RIDE_COURSES.airportloop.osm = ' + json.dumps(out, separators=(',', ':')) + ';\n')
print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')
