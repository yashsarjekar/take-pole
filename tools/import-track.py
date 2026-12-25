# Converts a TUMFTM racetrack-database CSV (x,y,w_right,w_left; y = north) into
# shared/monza-data.js (y = south, recentred on the real tarmac), rounded to 1 cm.
import csv, sys
rows = [list(map(float, r)) for r in csv.reader(open(sys.argv[1])) if r and not r[0].startswith('#')]
n = len(rows); out = []
for i, (x, y, wr, wl) in enumerate(rows):
    ax, ay = rows[i - 1][:2]; bx, by = rows[(i + 1) % n][:2]
    dx, dy = bx - ax, by - ay; l = (dx * dx + dy * dy) ** .5
    s = (wr - wl) / 2                       # shift centre toward the wider side
    out += [round(x + dy / l * s, 2), round(-(y - dx / l * s), 2), round((wr + wl) / 2, 2)]
open(sys.argv[2], 'w').write('// Monza centreline and half-widths, from TUMFTM/racetrack-database (LGPL-3.0),\n// derived from OpenStreetMap data (c) OpenStreetMap contributors.\nexport default ' + str(out).replace(' ', '') + ';\n')
print(n, 'points; half width', min(out[2::3]), '-', max(out[2::3]))
