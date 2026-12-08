"""Builds assets/airportloop_osm.js from a local NZTM2000 (EPSG:2193) DXF file.

Run after build_airportloop.py, from the project folder:
  python3 tools/build_airportloop_dxf.py [path/to/file.dxf]
Needs: ezdxf (pip install ezdxf)
"""
import base64
import json
import math
import os
import sys
import ezdxf

DXF_IN = sys.argv[1] if len(sys.argv) > 1 else 'KERIKERI-AIRPORT-LOOP.dxf'
COURSE_JS = '../assets/airportloop.js'
OUT = '../assets/airportloop_osm.js'

with open(COURSE_JS, 'r', encoding='utf-8') as f:
    txt = f.read()
course = json.loads(txt[txt.index('.airportloop = ') + len('.airportloop = '):].rstrip().rstrip(';'))
cE, cN = course['origin']
SIZE, CELLS = course['size'], course['cells']
HALF = SIZE / 2
road = [(p[0], p[2]) for p in course['road']]

def local(E, N):
    return (E - cE, -(N - cN))

def road_dist(x, z):
    return math.sqrt(min((px - x) ** 2 + (pz - z) ** 2 for px, pz in road))

inside = lambda x, z, m=0: abs(x) < HALF - m and abs(z) < HALF - m

def is_legend_item(E, N):
    # Filters out the legend key lines around E: 1682276-1682329, N: 6096900-6096940
    return (1682270 <= E <= 1682335) and (6096895 <= N <= 6096945)

def poly_stats(pts):
    """Returns (cx, cz, max_span, min_span) for filtering and roof style classification."""
    xs = [p[0] for p in pts]
    zs = [p[1] for p in pts]
    cx = (min(xs) + max(xs)) / 2
    cz = (min(zs) + max(zs)) / 2
    dx = max(xs) - min(xs)
    dz = max(zs) - min(zs)
    return cx, cz, max(dx, dz), min(dx, dz)

def get_poly_pts(e):
    """Extracts 2D NZTM points from LWPOLYLINE or POLYLINE."""
    if e.dxftype() == 'LWPOLYLINE':
        return [(p[0], p[1]) for p in e.get_points('xy')]
    elif e.dxftype() == 'POLYLINE':
        return [(v.dxf.location.x, v.dxf.location.y) for v in e.vertices]
    return []

doc = ezdxf.readfile(DXF_IN)
msp = doc.modelspace()

buildings = []  # [ring, h, roof_style]
woods = []
trees = []      # [x, z, r]
lines = []      # hedges and fences: [x1, z1, x2, z2, kind, height]
paths = []      # [x1, z1, x2, z2, width]
water = []      # list of local coordinate rings
posts = []      # [x, z, height]

for e in msp:
    layer = e.dxf.layer.upper()
    dtype = e.dxftype()
    thickness = float(getattr(e.dxf, 'thickness', 0.0) or 0.0)

    # 1. TREES = CIRCLE (center = location, radius = canopy size)
    if layer == 'TREE' and dtype == 'CIRCLE':
        E, N = e.dxf.center.x, e.dxf.center.y
        if is_legend_item(E, N):
            continue
        x, z = local(E, N)
        r = round(float(e.dxf.radius), 1)
        if inside(x, z, 20) and road_dist(x, z) > 4.5:
            trees.append([round(x, 1), round(z, 1), r])

    # 2. POLES / POSTS = POINT
    elif layer in ('POSTS', 'POLES') and dtype == 'POINT':
        E, N = e.dxf.location.x, e.dxf.location.y
        if is_legend_item(E, N):
            continue
        x, z = local(E, N)
        h = round(thickness, 1) if thickness > 0 else 2.0
        if inside(x, z, 20):
            posts.append([round(x, 1), round(z, 1), h])

    # Polylines for Buildings, Woods, Water, Hedges, Fences, Paths
    elif dtype in ('LWPOLYLINE', 'POLYLINE'):
        raw_pts = get_poly_pts(e)
        if len(raw_pts) < 2:
            continue
        if is_legend_item(raw_pts[0][0], raw_pts[0][1]):
            continue

        is_closed = e.closed or (
            len(raw_pts) >= 3
            and math.hypot(raw_pts[0][0] - raw_pts[-1][0], raw_pts[0][1] - raw_pts[-1][1]) < 0.01
        )
        pts = [local(E, N) for E, N in raw_pts]
        if is_closed and pts[0] != pts[-1]:
            pts.append(pts[0])

        # 3. BUILDINGS = Exact Closed Polyline Footprint
        if layer in ('BUILDING', 'BUILDING_PITCHED', 'BUILDING_FLAT') and is_closed and len(pts) >= 4:
            cx, cz, max_span, min_span = poly_stats(pts[:-1])
            if not inside(cx, cz, 40) or max_span > 140 or max_span < 2 or min_span < 2:
                continue
            min_rd = min(road_dist(px, pz) for px, pz in pts[:-1])
            if road_dist(cx, cz) > 700 or min_rd < 4.5:
                continue
            h = max(2.5, thickness) if thickness > 0 else 5.6
            if layer == 'BUILDING_PITCHED':
                roof_style = 1
            elif layer == 'BUILDING_FLAT':
                roof_style = 0
            else:
                roof_style = 0 if (h < 3.5 or min_span > 14) else 1
            ring = [[round(px, 1), round(pz, 1)] for px, pz in pts]
            buildings.append([ring, round(h, 1), roof_style])

        # 4. WOODLANDS = Closed Polyline
        elif layer == 'WOODS' and is_closed and len(pts) >= 4:
            woods.append(pts)

        # 5. WATER = Closed Polyline
        elif layer == 'WATER' and is_closed and len(pts) >= 4:
            water.append([[round(px, 1), round(pz, 1)] for px, pz in pts])

        # 6. HEDGES & FENCES = Polyline (kind 0 = hedge, 1 = fence/wall)
        elif layer in ('HEDGE', 'FENCE', 'WALL'):
            kind = 0 if layer == 'HEDGE' else 1
            h = round(thickness, 1) if thickness > 0 else (2.0 if kind == 0 else 1.5)
            for (x1, z1), (x2, z2) in zip(pts, pts[1:]):
                L = math.hypot(x2 - x1, z2 - z1)
                n = max(1, math.ceil(L / 6))
                for k in range(n):
                    ax, az = x1 + (x2 - x1) * k / n, z1 + (z2 - z1) * k / n
                    bx, bz = x1 + (x2 - x1) * (k + 1) / n, z1 + (z2 - z1) * (k + 1) * n
                    mx, mz = (ax + bx) / 2, (az + bz) / 2
                    if inside(mx, mz, 20) and 4.4 < road_dist(mx, mz) < 400:
                        lines.append([round(ax, 1), round(az, 1), round(bx, 1), round(bz, 1), kind, h])

        # 7. PATHS = Polyline (width = Global Width / const_width), auto-clipped at road edge
        elif layer == 'PATH':
            g_width = float(getattr(e.dxf, 'const_width', 0.0) or 0.0)
            if g_width <= 0 and dtype == 'LWPOLYLINE':
                w_pts = list(e.get_points('seb'))
                if w_pts and (w_pts[0][0] > 0 or w_pts[0][1] > 0):
                    g_width = max(w_pts[0][0], w_pts[0][1])
            width = round(g_width, 2) if g_width > 0 else 2.0
            min_clearance = 3.5 + width * 0.5  # Stops cleanly at the 3.5m tarmac edge

            for (x1, z1), (x2, z2) in zip(pts, pts[1:]):
                L = math.hypot(x2 - x1, z2 - z1)
                if L < 0.05:
                    continue
                n = max(1, math.ceil(L / 1.5))
                seg_start = None
                for k in range(n):
                    ax = x1 + (x2 - x1) * k / n
                    az = z1 + (z2 - z1) * k / n
                    bx = x1 + (x2 - x1) * (k + 1) / n
                    bz = z1 + (z2 - z1) * (k + 1) / n
                    mx, mz = (ax + bx) * 0.5, (az + bz) * 0.5
                    if inside(mx, mz, 20) and road_dist(mx, mz) >= min_clearance:
                        if seg_start is None:
                            seg_start = (ax, az)
                    else:
                        if seg_start is not None:
                            paths.append([
                                round(seg_start[0], 1),
                                round(seg_start[1], 1),
                                round(ax, 1),
                                round(az, 1),
                                width
                            ])
                            seg_start = None
                if seg_start is not None:
                    paths.append([
                        round(seg_start[0], 1),
                        round(seg_start[1], 1),
                        round(x2, 1),
                        round(z2, 1),
                        width
                    ])


# Rasterize woodland polygons onto the terrain grid bitmask
W = CELLS + 1
mask = bytearray(W * W)

def fill(poly, val):
    if poly[0] != poly[-1]:
        poly = poly + [poly[0]]
    zs = [p[1] for p in poly]
    z_start = max(0, math.ceil((min(zs) + HALF) / SIZE * CELLS))
    z_end = min(CELLS, math.floor((max(zs) + HALF) / SIZE * CELLS))
    for iz in range(z_start, z_end + 1):
        z = -HALF + iz * SIZE / CELLS
        xs = []
        for (x1, z1), (x2, z2) in zip(poly, poly[1:]):
            if (z1 <= z < z2) or (z2 <= z < z1):
                xs.append(x1 + (z - z1) / (z2 - z1) * (x2 - x1))
        xs.sort()
        for a, b in zip(xs[::2], xs[1::2]):
            x_start = max(0, math.ceil((a + HALF) / SIZE * CELLS))
            x_end = min(CELLS, math.floor((b + HALF) / SIZE * CELLS))
            for ix in range(x_start, x_end + 1):
                mask[iz * W + ix] = val

for p in woods:
    fill(p, 1)

bits = bytearray((len(mask) + 7) // 8)
for i, v in enumerate(mask):
    if v:
        bits[i >> 3] |= 1 << (i & 7)

print(
    f"buildings {len(buildings)}, trees {len(trees)}, hedge/fence pieces {len(lines)}, "
    f"paths {len(paths)}, water {len(water)}, posts {len(posts)}, "
    f"woodland {sum(mask) * (SIZE / CELLS) ** 2 / 1e6:.2f} km2"
)

out = {
    'buildings': buildings,
    'trees': trees,
    'lines': lines,
    'woods': base64.b64encode(bytes(bits)).decode(),
    'paths': paths,
    'water': water,
    'posts': posts,
    'credit': 'Course features from NZTM2000 DXF.'
}

with open(OUT, 'w', encoding='utf-8') as f:
    f.write('window.RIDE_COURSES.airportloop.osm = ' + json.dumps(out, separators=(',', ':')) + ';\n')
print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')