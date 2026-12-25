# Aligns OpenStreetMap features (Overpass JSON) to the track frame and writes
# public/surroundings.json: grandstands, buildings, old banking and tree points.
import json, math, random, re, sys
src, out = sys.argv[1], sys.argv[2]
load = lambda f: json.load(open(f'{src}/{f}.json'))['elements']
raw = [float(v) for v in re.search(r'\[(.*)\]', open('shared/monza-data.js').read(), re.S).group(1).split(',')]
trk = [(raw[i], raw[i + 1]) for i in range(0, len(raw), 3)]
LAT0, LON0 = 45.62, 9.285
KY = 111132.0; KX = 111320 * math.cos(math.radians(LAT0))
P = lambda g: ((g['lon'] - LON0) * KX, -(g['lat'] - LAT0) * KY)
race = load('race')
GP = ['Rettifilo di partenza', 'Curva Biassono', 'Curva Vialone', 'Curva del Serraglio', 'Lesmo 1', 'Lesmo 2', 'Curva Alboreto', 'Variante Ascari', 'Variante della Roggia', 'Variante del Rettifilo']
gp = []
for e in race:
    if e.get('tags', {}).get('name') in GP:
        q = [P(g) for g in e['geometry']]
        for a, b in zip(q, q[1:]):
            n = max(1, int(math.dist(a, b) / 6)); gp += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
# ICP: find rotation + translation taking OSM metres to track metres
near = lambda p, pts: min(pts, key=lambda q: (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2)
mid = lambda pts: ((min(p[0] for p in pts) + max(p[0] for p in pts)) / 2, (min(p[1] for p in pts) + max(p[1] for p in pts)) / 2)
a, b = mid(gp), mid(trk); th, tx, ty = 0.0, b[0] - a[0], b[1] - a[1]
T = lambda p: (math.cos(th) * p[0] - math.sin(th) * p[1] + tx, math.sin(th) * p[0] + math.cos(th) * p[1] + ty)
sub = trk[::2]
for it in range(40):
    pairs = sorted(((T(p), p) for p in gp[::3]), key=lambda t: 0)
    pairs = [(o, near(t, sub), t) for t, o in pairs]
    pairs.sort(key=lambda r: math.dist(r[1], r[2])); pairs = pairs[: int(len(pairs) * .85)]
    n = len(pairs); mo = [sum(r[0][k] for r in pairs) / n for k in (0, 1)]; mt = [sum(r[1][k] for r in pairs) / n for k in (0, 1)]
    sxx = sum((o[0] - mo[0]) * (t[0] - mt[0]) + (o[1] - mo[1]) * (t[1] - mt[1]) for o, t, _ in pairs)
    sxy = sum((o[0] - mo[0]) * (t[1] - mt[1]) - (o[1] - mo[1]) * (t[0] - mt[0]) for o, t, _ in pairs)
    th = math.atan2(sxy, sxx); tx = mt[0] - (math.cos(th) * mo[0] - math.sin(th) * mo[1]); ty = mt[1] - (math.sin(th) * mo[0] + math.cos(th) * mo[1])
d = sorted(math.dist(T(p), near(T(p), trk)) for p in gp[::3])
print(f'aligned: rotation {math.degrees(th):.3f} deg, median error {d[len(d)//2]:.1f} m, 90th percentile {d[int(len(d)*.9)]:.1f} m')
grid = {}
for p in trk: grid.setdefault((int(p[0] // 60), int(p[1] // 60)), []).append(p)
def dist(p, R=6):
    cx, cy = int(p[0] // 60), int(p[1] // 60); best = 1e9
    for r in range(R + 1):
        for i in range(-r, r + 1):
            for j in range(-r, r + 1):
                if max(abs(i), abs(j)) == r:
                    for q in grid.get((cx + i, cy + j), ()): best = min(best, math.dist(p, q))
        if best < r * 60: break
    return best
def inside(p, poly):
    c = False; j = len(poly) - 1
    for i in range(len(poly)):
        a, b = poly[i], poly[j]
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]: c = not c
        j = i
    return c
rd = lambda poly: [round(v, 1) for p in poly for v in p]
stands, blds, polys = [], [], []
for e in load('bld'):
    if e['type'] != 'way' or len(e.get('geometry', [])) < 4: continue
    poly = [T(P(g)) for g in e['geometry'][:-1]]; dm = min(dist(p) for p in poly); t = e['tags']
    if dm > 330: continue
    if dm < 9.5: print('skip, overlaps track:', t.get('name', t['building']), round(dm, 1)); continue
    name = t.get('name', ''); polys.append(poly)
    if t['building'] == 'grandstand' or name.startswith('Tribun'): stands.append(rd(poly))
    else:
        lv = float(re.sub(r'[^\d.]', '', t.get('building:levels', '')) or 0); h = 12 if name == 'Palazzina Box' else lv * 3.2 + 1 if lv else {'garage': 3, 'shed': 3, 'garages': 3, 'service': 3.5, 'apartments': 13}.get(t['building'], 6)
        blds.append([round(h, 1), 1 if name == 'Palazzina Box' else 0, rd(poly)])
bank = []
for e in race:
    nm = e.get('tags', {}).get('name', '')
    if nm.startswith('Sopraelevata') or 'anello alta' in nm: bank.append([1 if nm.startswith('Sopra') else 0, rd([T(P(g)) for g in e['geometry']])])
bp = [(b[1][i], b[1][i + 1]) for b in bank for i in range(0, len(b[1]), 2)]
bseg = []
for _, q in bank:
    pts = list(zip(q[::2], q[1::2]))
    for a, b in zip(pts, pts[1:]): n = max(1, int(math.dist(a, b) / 8)); bseg += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n + 1)]
bg = {}
for p in bseg: bg.setdefault((int(p[0] // 20), int(p[1] // 20)), []).append(p)
nearbank = lambda p: any(math.dist(p, q) < 13 for i in (-1, 0, 1) for j in (-1, 0, 1) for q in bg.get((int(p[0] // 20) + i, int(p[1] // 20) + j), ()))
woods = []
for e in load('wood'):
    for g in ([e['geometry']] if e['type'] == 'way' else [m['geometry'] for m in e['members'] if m.get('role') == 'outer' and m.get('geometry')]):
        q = [T(P(v)) for v in g]
        if len(q) > 3: woods.append(q)
random.seed(4); trees = []
boxes = [(min(p[0] for p in w), max(p[0] for p in w), min(p[1] for p in w), max(p[1] for p in w), w) for w in woods]
pb = [(min(p[0] for p in w) - 3, max(p[0] for p in w) + 3, min(p[1] for p in w) - 3, max(p[1] for p in w) + 3) for w in polys]
tries = 0
while len(trees) < 7000 and tries < 90000:
    tries += 1; q = random.choice(trk); s = 24 + 150 * random.random() ** 1.7; an = random.random() * 6.2832
    p = (q[0] + math.cos(an) * s, q[1] + math.sin(an) * s)
    if not any(b[0] < p[0] < b[1] and b[2] < p[1] < b[3] and inside(p, b[4]) for b in boxes): continue
    if dist(p) < 24 or nearbank(p) or any(b[0] < p[0] < b[1] and b[2] < p[1] < b[3] for b in pb): continue
    trees.append(p)
json.dump({'credit': 'Map data (c) OpenStreetMap contributors, ODbL', 'stands': stands, 'buildings': blds, 'banking': bank, 'trees': rd(trees)}, open(out, 'w'), separators=(',', ':'))
print(len(stands), 'grandstands,', len(blds), 'buildings,', len(bank), 'banking pieces,', len(woods), 'woods,', len(trees), 'trees from', tries, 'tries')
