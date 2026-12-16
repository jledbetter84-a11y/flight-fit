"""Pull every US disc golf course, hole, tee and basket from OpenStreetMap
through the public Overpass servers, in small map squares, and write them as
geojsonseq for build_courses.py.

Usage: python3 tools/fetch_overpass.py all.geojsonseq
Used when the Geofabrik downloads can't be reached. Data is from
OpenStreetMap (ODbL).
"""
import json, sys, time, urllib.parse, urllib.request

SERVERS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]
UA = "PineAndChain-course-build (github.com/jledbetter84-a11y/flight-fit)"

def boxes():  # (south, west, north, east)
    for w in range(-125, -66, 3):  # lower 48 in 3 degree strips, split north and south
        yield (24, w, 37, w + 3)
        yield (37, w, 50, w + 3)
    yield (51, -180, 72, -129)        # Alaska
    yield (18, -161, 23, -154)        # Hawaii
    yield (17.5, -68, 18.8, -64.5)    # Puerto Rico and the Virgin Islands

def query(b):
    bb = "%s,%s,%s,%s" % b
    return (f'[out:json][timeout:300];(nwr["leisure"="disc_golf_course"]({bb});'
            f'nwr["sport"="disc_golf"]({bb});nwr["disc_golf"]({bb}););out geom tags;')

def fetch(b):
    data = urllib.parse.urlencode({"data": query(b)}).encode()
    wait = 15
    for attempt in range(12):
        url = SERVERS[attempt % len(SERVERS)]
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=360) as r:
                d = json.load(r)
            if "remark" in d and "error" in d["remark"].lower():
                raise RuntimeError(d["remark"][:200])
            return d["elements"]
        except Exception as e:  # busy or blocked server: try the next one after a pause
            print(f"  {url.split('/')[2]}: {str(e)[:120]}", flush=True)
            time.sleep(wait)
            wait = min(wait * 2, 120)
    raise SystemExit(f"Could not fetch box {b} from any server")

def ring(geom):
    return [[p["lon"], p["lat"]] for p in geom or [] if p]

def geometry(el):
    t = el["type"]
    if t == "node":
        return {"type": "Point", "coordinates": [el["lon"], el["lat"]]}
    if t == "way":
        c = ring(el.get("geometry"))
        if len(c) < 2: return None
        tags = el.get("tags", {})
        closed = c[0] == c[-1] and len(c) > 3 and tags.get("disc_golf") != "hole"
        return {"type": "Polygon", "coordinates": [c]} if closed else {"type": "LineString", "coordinates": c}
    if t == "relation":
        outers = [ring(m.get("geometry")) for m in el.get("members", []) if m.get("type") == "way" and m.get("role") in ("outer", "")]
        outers = [o for o in outers if len(o) > 1]
        if not outers: return None
        # join pieces that share ends into closed rings
        rings, cur = [], []
        for o in outers:
            if not cur: cur = list(o)
            elif cur[-1] == o[0]: cur += o[1:]
            elif cur[-1] == o[-1]: cur += o[-2::-1]
            else: rings.append(cur); cur = list(o)
            if len(cur) > 3 and cur[0] == cur[-1]: rings.append(cur); cur = []
        if cur: rings.append(cur + [cur[0]])
        return {"type": "MultiPolygon", "coordinates": [[r] for r in rings if len(r) > 3]}
    return None

def main(out):
    seen, n = set(), 0
    with open(out, "w", encoding="utf-8") as f:
        for b in boxes():
            els = fetch(b)
            print(f"box {b}: {len(els)} items", flush=True)
            for el in els:
                fid = el["type"][0] + str(el["id"])
                if fid in seen: continue
                g = geometry(el)
                if not g: continue
                seen.add(fid); n += 1
                f.write(json.dumps({"type": "Feature", "id": fid, "properties": el.get("tags", {}), "geometry": g}) + "\n")
            time.sleep(3)
    print(f"{n} items written")
    if n < 1000: raise SystemExit("Too few items, something went wrong")

if __name__ == "__main__":
    main(sys.argv[1])
