"""Build Pine & Chain's course tiles from an osmium geojsonseq export.

Usage: python3 tools/build_courses.py all.geojsonseq data/courses
Writes one JSON file per 1x1 degree tile (named "<floor lat>_<floor lon>.json")
plus index.json. Data is from OpenStreetMap (ODbL).
"""
import json, math, os, re, sys
from datetime import datetime, timezone

src, out = sys.argv[1], sys.argv[2]
POINT_KINDS = {"tee", "basket", "pin", "target"}

def rings(g):
    t, c = g["type"], g["coordinates"]
    if t == "Point": return [[c]]
    if t == "LineString": return [c]
    if t == "Polygon": return [c[0]]
    if t == "MultiPolygon": return [p[0] for p in c]
    if t == "MultiLineString": return c
    return []

def dist(a, b):  # meters between [lat, lon]
    R = 6371008.8
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = p2 - p1, math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))

def inside(pt, ring):  # pt [lat, lon], ring of [lon, lat]
    x, y, ins = pt[1], pt[0], False
    for i in range(len(ring)):
        x1, y1 = ring[i]; x2, y2 = ring[i - 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: ins = not ins
    return ins

r5 = lambda v: round(v, 5)
ll = lambda c: [r5(c[1]), r5(c[0])]
num = lambda t: (lambda m: int(m.group()) if m else None)(re.search(r"\d+", str(t.get("ref") or t.get("name") or "")))

PART = re.compile(r"\b(hole\s*\d+|tee|basket|pin)\b", re.I)
courses, holes, points, seen = {}, [], [], set()
with open(src, encoding="utf-8") as f:
    for line in f:
        line = line.strip().lstrip("\x1e")
        if not line: continue
        ft = json.loads(line)
        p, g = ft.get("properties") or {}, ft.get("geometry")
        fid = str(ft.get("id") or p.get("@id") or "")
        if not g or not fid or fid in seen: continue
        seen.add(fid)
        dg = p.get("disc_golf")
        if dg == "hole" and g["type"] == "LineString":
            holes.append({"n": num(p), "path": [ll(c) for c in g["coordinates"]], "par": p.get("par"), "len": p.get("distance") or p.get("length")})
        elif dg in POINT_KINDS and g["type"] == "Point":
            points.append({"n": num(p), "kind": dg, "ll": ll(g["coordinates"]), "par": p.get("par")})
        elif p.get("leisure") == "disc_golf_course" or (p.get("sport") == "disc_golf" and not dg):
            if g["type"] == "Point" and p.get("leisure") != "disc_golf_course" and PART.search(p.get("name") or ""):
                continue  # a single tee or basket tagged loosely, not a course
            rs = rings(g)
            pts = [c for r in rs for c in r]
            if not pts: continue
            outer = max(rs, key=len) if g["type"] != "Point" else None
            area = 0.0
            if outer and len(outer) > 3:
                area = abs(sum(outer[i][0] * outer[i - 1][1] - outer[i - 1][0] * outer[i][1] for i in range(len(outer)))) / 2
            cen = [r5(sum(c[1] for c in pts) / len(pts)), r5(sum(c[0] for c in pts) / len(pts))]
            step = max(1, len(outer) // 160) if outer else 1
            courses[fid] = {
                "id": fid[0] + fid[1:], "type": {"n": "node", "w": "way", "r": "relation"}.get(fid[0], "node"), "oid": int(fid[1:]),
                "name": (p.get("name") or p.get("name:en") or "").strip(), "ll": cen,
                "holes": p.get("holes"), "par": p.get("par"), "web": p.get("website") or p.get("contact:website") or "",
                "access": p.get("access") or "", "fee": p.get("fee") or "", "lit": p.get("lit") or "",
                "operator": p.get("operator") or "", "note": p.get("description") or "",
                "_ring": outer if area else None, "_area": area,
                "outline": [ll(c) for c in outer[::step]] if area else None,
                "map": {},
            }

clist = list(courses.values())

def owner(pt):
    best, ba = None, None
    for c in clist:  # smallest outline that contains the point
        if c["_ring"] and abs(c["ll"][0] - pt[0]) < .2 and abs(c["ll"][1] - pt[1]) < .2 and inside(pt, c["_ring"]):
            if best is None or c["_area"] < ba: best, ba = c, c["_area"]
    if best: return best
    near, nd = None, 1500
    for c in clist:
        if abs(c["ll"][0] - pt[0]) > .03 or abs(c["ll"][1] - pt[1]) > .04: continue
        d = dist(pt, c["ll"])
        if d < nd: near, nd = c, d
    return near

def slot(c, n):
    return c["map"].setdefault(n, {"n": n})

loose = {}
for h in holes:
    mid = h["path"][len(h["path"]) // 2]
    c = owner(mid)
    if not c: continue
    if h["n"] is None:
        loose.setdefault(c["id"], []).append(h); continue
    s = slot(c, h["n"])
    if "path" not in s or len(h["path"]) > len(s["path"]): s["path"] = h["path"]
    s.setdefault("tee", h["path"][0]); s.setdefault("basket", h["path"][-1])
    if h["par"] and str(h["par"]).isdigit(): s["par"] = int(h["par"])
    if h["len"]:
        v = re.sub(r"[^\d.]", "", str(h["len"]))
        if v:
            m = float(v); s["len"] = round(m / 3.28084 if re.search(r"ft|'", str(h["len"])) else m, 1)
for p in points:
    c = owner(p["ll"])
    if not c or p["n"] is None: continue
    s = slot(c, p["n"])
    s["tee" if p["kind"] == "tee" else "basket"] = p["ll"]
    if p["par"] and str(p["par"]).isdigit() and "par" not in s: s["par"] = int(p["par"])

tiles = {}
for c in clist:
    hs = sorted((h for h in c["map"].values() if 0 < h["n"] < 60), key=lambda h: h["n"])
    for h in hs:
        if "len" not in h and "tee" in h and "basket" in h: h["len"] = round(dist(h["tee"], h["basket"]), 1)
        if "path" not in h and "tee" in h and "basket" in h: h["path"] = [h["tee"], h["basket"]]
    rec = {k: v for k, v in c.items() if not k.startswith("_") and k != "map" and v not in ("", None)}
    if hs: rec["map"] = hs
    if c["id"] in loose and not hs: rec["unnumbered"] = len(loose[c["id"]])
    key = f"{math.floor(c['ll'][0])}_{math.floor(c['ll'][1])}"
    tiles.setdefault(key, []).append(rec)

os.makedirs(out, exist_ok=True)
for name in os.listdir(out):
    if name.endswith(".json"): os.remove(os.path.join(out, name))
for key, recs in tiles.items():
    recs.sort(key=lambda r: r["id"])
    with open(os.path.join(out, key + ".json"), "w", encoding="utf-8") as f:
        json.dump(recs, f, separators=(",", ":"), ensure_ascii=False)
with open(os.path.join(out, "index.json"), "w") as f:
    json.dump({"built": datetime.now(timezone.utc).strftime("%Y-%m-%d"), "courses": len(clist),
               "withHoles": sum(1 for c in clist if c["map"]), "tiles": sorted(tiles)}, f, separators=(",", ":"))
print(f"{len(clist)} courses, {sum(1 for c in clist if c['map'])} with holes, {len(tiles)} tiles")
