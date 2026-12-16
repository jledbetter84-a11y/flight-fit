"""Add hand-kept courses (tools/local_courses.json) to the built course tiles.

Each course is placed at the middle of the park it is in, found by name on
OpenStreetMap through the public Overpass servers. A course already on the
map within 700 m is kept as it is; if it has no name, it takes this one.
Usage: python3 tools/local_courses.py data/courses
"""
import json, math, os, re, sys, time, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(__file__))
from fetch_overpass import SERVERS, UA

def ask(q):
    data = urllib.parse.urlencode({"data": q}).encode()
    for attempt in range(4):
        try:
            req = urllib.request.Request(SERVERS[attempt % len(SERVERS)], data=data, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=70) as r:
                return json.load(r).get("elements", [])
        except Exception as e:
            print("  retry:", e); time.sleep(5 * (attempt + 1))
    return None

def dist(a, b):
    p = math.pi / 180
    x = (b[1] - a[1]) * p * math.cos((a[0] + b[0]) * p / 2); y = (b[0] - a[0]) * p
    return 6371000 * math.hypot(x, y)

OK_KIND = {("leisure", "park"), ("leisure", "recreation_ground"), ("leisure", "nature_reserve"),
           ("leisure", "pitch"), ("leisure", "disc_golf_course"), ("amenity", "school"),
           ("amenity", "university"), ("amenity", "college"), ("boundary", "protected_area")}

def nominatim(name, box):
    """Second try through Nominatim's search, which matches names loosely. Only parks,
    schools and courses inside the box count, so a shop or street of the same name is skipped."""
    s, w, n, e = box
    q = urllib.parse.urlencode({"q": name + ", Tennessee", "format": "jsonv2", "limit": 8,
                                "viewbox": f"{w},{n},{e},{s}", "bounded": 1})
    for attempt in range(3):
        try:
            req = urllib.request.Request("https://nominatim.openstreetmap.org/search?" + q, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                rows = json.load(r)
            break
        except Exception as ex:
            print("  retry:", ex); time.sleep(3 * (attempt + 1))
    else:
        return None
    for r in rows:
        if (r.get("category"), r.get("type")) in OK_KIND:
            t = {"node": "node", "way": "way", "relation": "relation"}.get(r.get("osm_type"), "node")
            return [round(float(r["lat"]), 5), round(float(r["lon"]), 5)], t, int(r["osm_id"])
    return None

def place(name, box):
    hit = overpass(name, box)
    if hit: return hit
    time.sleep(1.1)
    return nominatim(name, box)

def overpass(name, box):
    bb = "%s,%s,%s,%s" % tuple(box)
    nm = name.replace('"', '\\"')
    els = ask(f'[out:json][timeout:50];nwr["name"="{nm}"]({bb});out center tags;')
    if not els: return None
    rank = lambda e: (0 if (e.get("tags", {}).get("leisure") in ("park", "recreation_ground", "nature_reserve", "pitch")) else
                      1 if e.get("tags", {}).get("amenity") in ("school", "university", "college") else 2,
                      0 if e["type"] != "node" else 1)
    e = sorted(els, key=rank)[0]
    c = e.get("center") or {"lat": e.get("lat"), "lon": e.get("lon")}
    if c.get("lat") is None: return None
    return [round(c["lat"], 5), round(c["lon"], 5)], e["type"], e["id"]

def main(out):
    src = json.load(open(os.path.join(os.path.dirname(__file__), "local_courses.json")))
    ix_path = os.path.join(out, "index.json")
    ix = json.load(open(ix_path))
    tiles = {}
    def tile(k):
        if k not in tiles:
            p = os.path.join(out, k + ".json")
            tiles[k] = json.load(open(p)) if os.path.exists(p) else []
        return tiles[k]
    added = named = 0
    for c in src["courses"]:
        hit = None
        for n in c["find"]:
            hit = place(n, src["box"]); time.sleep(1)
            if hit: break
        if not hit: print("not found:", c["name"]); continue
        ll, typ, oid = hit
        k = "%d_%d" % (math.floor(ll[0]), math.floor(ll[1]))
        near = [r for kk in {k} for r in tile(kk) if dist(r["ll"], ll) < 700]
        if near:
            r = min(near, key=lambda r: dist(r["ll"], ll))
            if not r.get("name"): r["name"] = c["name"]; named += 1
            if not r.get("holes"): r["holes"] = str(c["holes"])
            print("already mapped:", c["name"], "->", r["id"]); continue
        tile(k).append({"id": "k" + re.sub(r"[^a-z0-9]+", "-", c["name"].lower()).strip("-"), "type": typ, "oid": oid,
                        "name": c["name"], "ll": ll, "holes": str(c["holes"])})
        added += 1; print("added:", c["name"], ll)
    for k, rows in tiles.items():
        json.dump(rows, open(os.path.join(out, k + ".json"), "w"), separators=(",", ":"))
        if k not in ix["tiles"]: ix["tiles"].append(k)
    ix["tiles"].sort(); ix["courses"] = ix.get("courses", 0) + added
    json.dump(ix, open(ix_path, "w"), separators=(",", ":"))
    print(f"added {added}, named {named}")

if __name__ == "__main__":
    main(sys.argv[1])
