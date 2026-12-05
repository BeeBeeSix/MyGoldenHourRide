"""Builds assets/airportloop.js: a road line plus a terrain height grid, same schema as assets/leckhampton.js.

Inputs (both already in NZ):
  - a GeoJSON loop (WGS84 lon/lat), first ring of the first feature
  - a 1-2 m DEM GeoTIFF in EPSG:2193 (NZTM2000)
Local metres are plain NZTM: x = E - origin E, z = -(N - origin N). No grid-reference maths needed.
Terrain beyond the DEM edge is filled with the nearest edge height.

Run from the project folder:
  python3 tools/build_airportloop.py MyCourse_export.geojson Course_dem_2m.tif [start_height_m]
Needs: numpy, scipy, rasterio, pyproj
"""
import base64, json, math, os, sys
import numpy as np
import rasterio
from pyproj import Transformer
from scipy.ndimage import map_coordinates, uniform_filter

GEOJSON = sys.argv[1] if len(sys.argv) > 1 else 'MyCourse_export.geojson'
DEM = sys.argv[2] if len(sys.argv) > 2 else 'Course_dem_2m.tif'
START_H = float(sys.argv[3]) if len(sys.argv) > 3 else None       # known ground-truth height at the start, for the check
NAME, OUT = 'AirportLoop', 'assets/airportloop.js'
MARGIN = 1000                                                      # terrain beyond the road, each side (m)
STEP, CELL = 5, 10

# ---- DEM
src = rasterio.open(DEM)
assert src.crs.to_epsg() == 2193, 'DEM is not EPSG:2193'
dem = src.read(1).astype('float64')
bad = (dem < -500) | (dem > 2000) | (src.nodata is not None and dem == src.nodata)
if bad.any(): dem[bad] = np.nan
if np.isnan(dem).any():                                            # fill holes from the mean so interpolation stays finite
    dem[np.isnan(dem)] = np.nanmean(dem)
res = src.res[0]; left, top = src.bounds.left, src.bounds.top

def at(E, N, a=dem):                                               # bilinear height at NZTM E, N (clamped to the DEM edge)
    col = (np.atleast_1d(E) - left) / res - 0.5; row = (top - np.atleast_1d(N)) / res - 0.5
    return map_coordinates(a, [row, col], order=1, mode='nearest')

# ---- route
g = json.load(open(GEOJSON))
ring = g['features'][0]['geometry']['coordinates']
ring = ring[0] if isinstance(ring[0][0], list) else ring          # Polygon ring or LineString
tr = Transformer.from_crs(4326, 2193, always_xy=True)
bng = [tr.transform(p[0], p[1]) for p in ring]
if math.hypot(bng[0][0] - bng[-1][0], bng[0][1] - bng[-1][1]) > 1: bng.append(bng[0])    # close the loop
line = [bng[0]]; carry = 0                                         # resample every 5 m
for a, b in zip(bng, bng[1:]):
    L = math.hypot(b[0] - a[0], b[1] - a[1])
    if L == 0: continue
    d = STEP - carry
    while d <= L:
        line.append((a[0] + (b[0] - a[0]) * d / L, a[1] + (b[1] - a[1]) * d / L)); d += STEP
    carry = L - (d - STEP)
print('route: %d m after resampling; gap between ends %.1f m' % (len(line) * STEP, math.hypot(line[0][0] - line[-1][0], line[0][1] - line[-1][1])))

# ---- road heights: the flattest point across the road, then the same smoothing as Leckhampton
hts = []
for k, (E, N) in enumerate(line):
    a, b = line[max(0, k - 1)], line[min(len(line) - 1, k + 1)]
    L = math.hypot(b[0] - a[0], b[1] - a[1]) or 1; pe, pn = -(b[1] - a[1]) / L, (b[0] - a[0]) / L
    best = None
    for off in range(-7, 8):
        h0, h1, h2 = (float(at(E + pe * (off + o), N + pn * (off + o))[0]) for o in (-1.5, 0, 1.5))
        flat = abs(h2 - h0) + abs(off) * 0.02
        if best is None or flat < best[0]: best = (flat, h1)
    hts.append(best[1])
raw_start = hts[0]
med = [sorted(hts[max(0, k - 2): k + 3])[len(hts[max(0, k - 2): k + 3]) // 2] for k in range(len(hts))]
for _ in range(2):
    med = [sum(med[max(0, k - 3): k + 4]) / len(med[max(0, k - 3): k + 4]) for k in range(len(med))]
hts = med
grades = [(hts[k + 4] - hts[k]) / 20 * 100 for k in range(len(hts) - 4)]
print('road heights: min %.1f max %.1f, steepest up %.1f%%, down %.1f%%, climb %.0f m' % (min(hts), max(hts), max(grades), min(grades), sum(max(0, hts[k + 1] - hts[k]) for k in range(len(hts) - 1))))
print('start height: %.2f m (before smoothing %.2f)%s' % (hts[0], raw_start, '' if START_H is None else ', ground truth %.2f, off by %+.2f' % (START_H, hts[0] - START_H)))

# ---- terrain at 10 m: 5 x 5 block average of the DEM, sampled at the grid vertices
Es, Ns = [p[0] for p in line], [p[1] for p in line]
cE, cN = round((min(Es) + max(Es)) / 2 / CELL) * CELL, round((min(Ns) + max(Ns)) / 2 / CELL) * CELL
size = math.ceil((max(max(Es) - min(Es), max(Ns) - min(Ns)) + 2 * MARGIN) / 200) * 200
cells = size // CELL
soft = uniform_filter(dem, size=max(1, round(CELL / res)), mode='nearest')
ex = cE - size / 2 + np.arange(cells + 1) * CELL
nz = cN + size / 2 - np.arange(cells + 1) * CELL                    # row 0 is the north edge
EE, NN = np.meshgrid(ex, nz)
grid = at(EE.ravel(), NN.ravel(), soft)
out_of_dem = ((EE < left) | (EE > src.bounds.right) | (NN < src.bounds.bottom) | (NN > top)).mean()
lo, hi = float(grid.min()), float(grid.max())
print('terrain: %d m square, %d cells, %.0f%% beyond the DEM edge (filled from the nearest edge), heights %.1f to %.1f m' % (size, cells, out_of_dem * 100, lo, hi))
q = ((grid - lo) / (hi - lo) * 65535).round().astype('<u2').tobytes()

road = [[round(line[k][0] - cE, 2), round(hts[k], 2), round(-(line[k][1] - cN), 2)] for k in range(0, len(line) - 1, 3)]
course = {'name': NAME, 'size': size, 'cells': cells, 'origin': [cE, cN], 'epsg': 2193, 'demMin': lo, 'demMax': hi, 'road': road,
          'credit': 'Route and heights: supplied survey data (NZTM2000).',
          'dem': base64.b64encode(q).decode()}
open(OUT, 'w').write('window.RIDE_COURSES = window.RIDE_COURSES || {};\nwindow.RIDE_COURSES.airportloop = ' + json.dumps(course) + ';\n')
print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB;', len(road), 'road points')
