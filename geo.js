/* Pine & Chain: location, course data from OpenStreetMap, and distance helpers. */
(() => {
  "use strict";
  // Live map servers, tried in order. The built-in course list (data/courses) comes first, so these are a backup.
  const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
  const R = 6371008.8;
  const rad = d => d * Math.PI / 180;

  // Distance in meters between two [lat, lon] points.
  function dist(a, b) {
    if (!a || !b) return null;
    const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  // Compass bearing in degrees from a to b.
  function bearing(a, b) {
    const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
    const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  // ---------- Units ----------
  let units = "ft";
  const setUnits = u => { units = u === "m" ? "m" : "ft"; };
  const getUnits = () => units;
  // Short distances (on a hole) in feet or meters.
  const short = m => m == null ? "n/a" : units === "m" ? Math.round(m) : Math.round(m * 3.28084);
  const shortU = () => units === "m" ? "m" : "ft";
  // Longer distances (to a course) in miles or kilometers.
  function far(m) {
    if (m == null) return "";
    if (units === "m") return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
    const mi = m / 1609.344;
    return mi < 0.2 ? `${Math.round(m * 3.28084 / 10) * 10} ft` : `${mi.toFixed(mi < 10 ? 1 : 0)} mi`;
  }

  // ---------- Live location ----------
  const listeners = new Set();
  let watchId = null, last = null, lastErr = null;
  function emit() { listeners.forEach(f => { try { f(last, lastErr); } catch (e) {} }); }
  function watch(fn) {
    listeners.add(fn);
    if (watchId == null && "geolocation" in navigator) {
      try {
        watchId = navigator.geolocation.watchPosition(p => {
          last = { ll: [p.coords.latitude, p.coords.longitude], acc: p.coords.accuracy, at: p.timestamp };
          lastErr = null; emit();
        }, err => { lastErr = err.code === 1 ? "denied" : "unavailable"; emit(); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
      } catch (e) { lastErr = "unavailable"; }
    } else if (!("geolocation" in navigator)) lastErr = "unavailable";
    if (last || lastErr) setTimeout(() => fn(last, lastErr), 0);
    return () => { listeners.delete(fn); if (!listeners.size && watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; } };
  }
  function once() {
    return new Promise((res, rej) => {
      if (!("geolocation" in navigator)) return rej(new Error("unavailable"));
      if (last && Date.now() - last.at < 60000) return res(last);
      navigator.geolocation.getCurrentPosition(p => {
        last = { ll: [p.coords.latitude, p.coords.longitude], acc: p.coords.accuracy, at: p.timestamp };
        res(last);
      }, err => rej(new Error(err.code === 1 ? "denied" : "unavailable")), { enableHighAccuracy: false, maximumAge: 60000, timeout: 15000 });
    });
  }
  const current = () => last;

  // ---------- OpenStreetMap ----------
  async function overpass(q) {
    let lastE;
    for (const url of OVERPASS) {
      try {
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
        const res = await fetch(url, { method: "POST", body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: ctl.signal });
        clearTimeout(t);
        if (!res.ok) throw new Error("http " + res.status);
        return await res.json();
      } catch (e) { lastE = e; }
    }
    throw lastE || new Error("offline");
  }
  const center = e => e.center ? [e.center.lat, e.center.lon] : e.lat != null ? [e.lat, e.lon] : null;
  const cleanName = t => (t.name || t["name:en"] || "").trim();

  // ---------- Built-in course list ----------
  // Built monthly from OpenStreetMap into 1 by 1 degree tiles, served with the app.
  const tiles = new Map();
  let tileIndex = null;
  function index() {
    if (!tileIndex) tileIndex = fetch("data/courses/index.json").then(r => r.ok ? r.json() : null).catch(() => null);
    return tileIndex;
  }
  function tile(key) {
    if (!tiles.has(key)) tiles.set(key, fetch("data/courses/" + key + ".json").then(r => r.ok ? r.json() : []).catch(() => { tiles.delete(key); return null; }));
    return tiles.get(key);
  }
  const keyOf = ll => Math.floor(ll[0]) + "_" + Math.floor(ll[1]);
  const fromRec = r => ({
    id: r.id, osm: [r.type, r.oid], name: r.name || "Unnamed course", ll: r.ll,
    holes: parseInt(r.holes, 10) || (r.map ? r.map.length : null), par: parseInt(r.par, 10) || null,
    web: r.web || "", access: r.access || "", fee: r.fee || "", lit: r.lit || "", operator: r.operator || "", note: r.note || "",
    mapped: r.map ? r.map.length : 0
  });
  // Courses from the built-in list within radius meters. Returns null when the list can’t be read.
  async function local(ll, radius) {
    const ix = await index(); if (!ix) return null;
    const have = new Set(ix.tiles), dLat = radius / 110540, dLon = radius / (111320 * Math.cos(rad(ll[0])));
    const keys = new Set();
    for (const a of [ll[0] - dLat, ll[0], ll[0] + dLat]) for (const o of [ll[1] - dLon, ll[1], ll[1] + dLon]) keys.add(keyOf([a, o]));
    const want = [...keys].filter(k => have.has(k));
    const got = await Promise.all(want.map(tile));
    if (got.some(g => g === null)) return null;
    return got.flat().map(fromRec).map(c => ({ ...c, d: dist(ll, c.ll) })).filter(c => c.d <= radius).sort((a, b) => a.d - b.d);
  }
  // Course names in the tiles already loaded, for search by name.
  async function byName(q) {
    const t = q.toLowerCase(), out = [];
    for (const p of tiles.values()) { const g = await p; if (g) g.forEach(r => { if ((r.name || "").toLowerCase().includes(t)) out.push(fromRec(r)); }); }
    return out;
  }

  // Disc golf courses within radius meters of a point. Built-in list first, live map as a backup.
  async function nearby(ll, radius = 40000) {
    const mine = await local(ll, radius);
    if (mine && mine.length) return nameParks(mine);
    try { return nameParks(await live(ll, radius)); }
    catch (e) { if (mine) return mine; throw e; }
  }
  // Many mapped courses carry no name of their own. Borrow the name of the park they sit in.
  const PARKS = "pinechain.parks";
  async function nameParks(list) {
    let memo = {}; try { memo = JSON.parse(localStorage.getItem(PARKS) || "{}"); } catch (e) {}
    let asked = 0;
    for (const c of list.slice(0, 8)) {
      if (c.name !== "Unnamed course" || !c.ll) continue;
      if (memo[c.id] === undefined && asked < 3) {
        asked++;
        try {
          const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 4000);
          const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&lat=${c.ll[0]}&lon=${c.ll[1]}`, { headers: { "Accept": "application/json" }, signal: ctl.signal });
          clearTimeout(t);
          const d = r.ok ? await r.json() : null, a = (d && d.address) || {};
          memo[c.id] = (d && d.name) || a.park || a.leisure || a.neighbourhood || a.suburb || "";
          if (asked < 3) await new Promise(ok => setTimeout(ok, 1100));
        } catch (e) { continue; }
      }
      const park = memo[c.id];
      if (park) c.name = /disc golf/i.test(park) ? park : park + " disc golf";
    }
    try { localStorage.setItem(PARKS, JSON.stringify(memo)); } catch (e) {}
    return list;
  }
  async function live(ll, radius) {
    const q = `[out:json][timeout:25];(nwr["leisure"="disc_golf_course"](around:${radius},${ll[0]},${ll[1]});nwr["sport"="disc_golf"]["disc_golf"!~"."](around:${radius},${ll[0]},${ll[1]}););out tags center;`;
    const d = await overpass(q);
    return d.elements.map(e => {
      const t = e.tags || {};
      return {
        id: e.type[0] + e.id, osm: [e.type, e.id], name: cleanName(t) || "Unnamed course", ll: center(e),
        holes: parseInt(t.holes, 10) || null, par: parseInt(t.par, 10) || null,
        web: t.website || t["contact:website"] || "", access: t.access || "", fee: t.fee || "", lit: t.lit || "",
        operator: t.operator || "", note: t.description || ""
      };
    }).filter(c => c.ll).map(c => ({ ...c, d: dist(ll, c.ll) })).sort((a, b) => a.d - b.d);
  }

  // Holes, tees and baskets mapped for one course.
  async function holes(course) {
    const ix = course.ll && await index();
    if (ix && ix.tiles.includes(keyOf(course.ll))) {
      const g = await tile(keyOf(course.ll));
      const r = g && g.find(x => x.id === course.id);
      if (r) return { holes: (r.map || []).map(h => ({ ...h })), outline: r.outline || null, fetched: new Date().toISOString(), src: "built", unnumbered: r.unnumbered || 0 };
    }
    return liveHoles(course);
  }
  async function liveHoles(course) {
    const [type, id] = course.osm;
    const parts = `way(area.a)["disc_golf"="hole"];node(area.a)["disc_golf"~"^(tee|basket|pin|target)$"];`;
    const around = `way(around:900,${course.ll[0]},${course.ll[1]})["disc_golf"="hole"];node(around:900,${course.ll[0]},${course.ll[1]})["disc_golf"~"^(tee|basket|pin|target)$"];`;
    let q;
    if (type === "way") q = `[out:json][timeout:25];way(${id});map_to_area->.a;(${parts});out geom;way(${id});out geom;`;
    else if (type === "relation") q = `[out:json][timeout:25];rel(${id});map_to_area->.a;(${parts});out geom;`;
    else q = `[out:json][timeout:25];(${around});out geom;`;
    let d = await overpass(q);
    let els = d.elements;
    if (type !== "node" && !els.some(e => e.tags && e.tags.disc_golf)) {
      d = await overpass(`[out:json][timeout:25];(${around});out geom;`); els = d.elements.concat(els);
    }
    const outline = els.find(e => e.type === "way" && e.id === id && e.geometry) || null;
    const byRef = new Map();
    const refOf = t => { const m = String(t.ref || t.name || "").match(/\d+/); return m ? +m[0] : null; };
    const slot = n => { if (!byRef.has(n)) byRef.set(n, { n }); return byRef.get(n); };
    els.filter(e => e.type === "way" && e.tags && e.tags.disc_golf === "hole" && e.geometry).forEach(e => {
      const n = refOf(e.tags); if (n == null) return;
      const h = slot(n);
      const path = e.geometry.map(g => [g.lat, g.lon]);
      if (!h.path || path.length > h.path.length) h.path = path;
      h.tee = h.tee || path[0]; h.basket = h.basket || path[path.length - 1];
      if (e.tags.par) h.par = parseInt(e.tags.par, 10) || h.par;
      const len = parseFloat(String(e.tags.distance || e.tags.length || "").replace(/[^\d.]/g, ""));
      if (len) h.len = /ft|'/.test(e.tags.distance || e.tags.length || "") ? len / 3.28084 : len;
    });
    els.filter(e => e.type === "node" && e.tags && e.tags.disc_golf).forEach(e => {
      const n = refOf(e.tags); if (n == null) return;
      const h = slot(n); const ll = [e.lat, e.lon];
      if (e.tags.disc_golf === "tee") h.tee = ll; else h.basket = ll;
      if (e.tags.par && !h.par) h.par = parseInt(e.tags.par, 10) || null;
    });
    const list = [...byRef.values()].filter(h => h.n > 0 && h.n < 60).sort((a, b) => a.n - b.n);
    list.forEach(h => { if (!h.len && h.tee && h.basket) h.len = dist(h.tee, h.basket); if (!h.path && h.tee && h.basket) h.path = [h.tee, h.basket]; });
    return { holes: list, outline: outline ? outline.geometry.map(g => [g.lat, g.lon]) : null, fetched: new Date().toISOString() };
  }

  // Town or address search, to look for courses somewhere else.
  async function place(q) {
    const res = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=" + encodeURIComponent(q), { headers: { "Accept": "application/json" } });
    if (!res.ok) throw new Error("http");
    const d = await res.json();
    return d.map(x => ({ name: x.display_name, short: x.name || String(x.display_name).split(",")[0], ll: [+x.lat, +x.lon], cls: x.category || x.class, type: x.type, osm: [x.osm_type, +x.osm_id] }));
  }

  // ---------- Hole drawing ----------
  // Draws a hole as SVG: fairway line from tee to basket, with the player’s dot when close by.
  // Free satellite photos: USGS National Map orthoimagery (public domain, 6 inch to 1 meter in most of the US).
  const SAT = "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage";
  const SAT_CREDIT = "Imagery USGS, USDA";
  function satImage(w, s, e, n, pw, ph) {
    return `${SAT}?bbox=${w.toFixed(6)},${s.toFixed(6)},${e.toFixed(6)},${n.toFixed(6)}&bboxSR=4326&imageSR=4326&size=${pw},${ph}&format=jpg&f=image`;
  }
  // The same photos, pre-cut into tiles: soft at close range, but they come back in a fraction of a second.
  const TILES = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}";
  const TZ = 16;
  // Map layer: quick tiles everywhere, with the sharp photo laid over them once you zoom in close.
  function satLayer(L) {
    const R = 20037508.342789244;
    const Sharp = L.TileLayer.extend({
      getTileUrl(c) {
        const sz = 2 * R / Math.pow(2, c.z), x0 = -R + c.x * sz, y1 = R - c.y * sz;
        return `${SAT}?bbox=${x0.toFixed(2)},${(y1 - sz).toFixed(2)},${(x0 + sz).toFixed(2)},${y1.toFixed(2)}&bboxSR=3857&imageSR=3857&size=512,512&format=jpg&f=image`;
      }
    });
    return L.layerGroup([
      L.tileLayer(TILES, { maxNativeZoom: TZ, maxZoom: 20, attribution: SAT_CREDIT, className: "satlayer" }),
      new Sharp("", { minZoom: 17, maxZoom: 20, tileSize: 256, className: "satlayer sharp" })
    ]);
  }
  const tileX = (lon, z) => (lon + 180) / 360 * Math.pow(2, z);
  const tileY = (lat, z) => { const r = rad(lat); return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z); };
  const tileLon = (x, z) => x / Math.pow(2, z) * 360 - 180;
  const tileLat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / Math.pow(2, z)))) * 180 / Math.PI;
  // The area of photo for one hole: the whole hole with a wide margin, so the address doesn’t change while you play it.
  function satBox(h) {
    const pts = h.path || [h.tee, h.basket];
    const lat0 = h.tee[0], KX = Math.cos(rad(lat0)) * 111320, KY = 110540;
    const la = pts.map(p => p[0]), lo = pts.map(p => p[1]);
    const len = Math.max(dist(h.tee, h.basket), 60), m = Math.max(90, len * 0.9);
    const S = Math.min(...la) - m / KY, N = Math.max(...la) + m / KY, W = Math.min(...lo) - m / KX, E = Math.max(...lo) + m / KX;
    const mw = (E - W) * KX, mh = (N - S) * KY, px = Math.min(1600, Math.round(Math.max(mw, mh) * 2.4));
    const pw = Math.round(mw >= mh ? px : px * mw / mh), ph = Math.round(mh >= mw ? px : px * mh / mw);
    return { S, N, W, E, mw, mh, url: satImage(W, S, E, N, pw, ph) };
  }
  // Every address a hole’s photo uses, so the app can fetch them ahead of time.
  function satUrls(h) {
    if (!h || !h.tee || !h.basket) return [];
    const B = satBox(h), out = [B.url];
    for (let x = Math.floor(tileX(B.W, TZ)); x <= Math.floor(tileX(B.E, TZ)); x++)
      for (let y = Math.floor(tileY(B.N, TZ)); y <= Math.floor(tileY(B.S, TZ)); y++)
        out.push(TILES.replace("{z}", TZ).replace("{y}", y).replace("{x}", x));
    return out;
  }

  // A north-up photo of the ground around a spot, for holes nobody has laid out yet.
  function areaSVG(center, me, w = 340, hgt = 230, spanM = 360) {
    const lat0 = center[0], lon0 = center[1], KX = Math.cos(rad(lat0)) * 111320, KY = 110540;
    const sc = hgt / spanM, hw = w / 2 / sc, hh = spanM / 2;
    const W = lon0 - hw / KX, E = lon0 + hw / KX, S = lat0 - hh / KY, N = lat0 + hh / KY;
    const px = Math.min(1600, Math.round(hw * 2 * 2.4)), url = satImage(W, S, E, N, px, Math.round(px * hgt / w));
    const at = (lat, lon) => [w / 2 + (lon - lon0) * KX * sc, hgt / 2 - (lat - lat0) * KY * sc];
    let tiles = "";
    for (let x = Math.floor(tileX(W, TZ)); x <= Math.floor(tileX(E, TZ)); x++)
      for (let y = Math.floor(tileY(N, TZ)); y <= Math.floor(tileY(S, TZ)); y++) {
        const [x0, y0] = at(tileLat(y, TZ), tileLon(x, TZ)), [x1, y1] = at(tileLat(y + 1, TZ), tileLon(x + 1, TZ));
        tiles += `<image class="satlo" href="${TILES.replace("{z}", TZ).replace("{y}", y).replace("{x}", x)}" x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${(x1 - x0 + .6).toFixed(1)}" height="${(y1 - y0 + .6).toFixed(1)}" preserveAspectRatio="none"/>`;
      }
    let dot = "";
    if (me) { const [mx, my] = at(me[0], me[1]); if (mx > 0 && mx < w && my > 0 && my < hgt) dot = `<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="11" class="me-halo"/><circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="5.5" class="me"/>`; }
    return `<svg viewBox="0 0 ${w} ${hgt}" class="holesvg withsat" role="img" aria-label="Satellite photo of the course">
      <rect width="${w}" height="${hgt}" class="satbg"/><g class="satg" data-k="${url}">${tiles}<image class="sat" href="${url}" x="0" y="0" width="${w}" height="${hgt}" preserveAspectRatio="none"/></g><rect width="${w}" height="${hgt}" class="satshade"/>
      ${dot}<text x="${w - 8}" y="${hgt - 8}" class="satcredit" text-anchor="end">${SAT_CREDIT}</text></svg>`;
  }

  function holeSVG(h, me, w = 320, hgt = 200, sat = false) {
    if (!h || !h.tee || !h.basket) return "";
    const pts = (h.path || [h.tee, h.basket]).slice();
    const near = me && dist(me, h.basket) < 600;
    const all = pts.concat(near ? [me] : []);
    // Rotate so the hole plays bottom to top.
    const b = bearing(h.tee, h.basket) * Math.PI / 180;
    const lat0 = h.tee[0], lon0 = h.tee[1], k = Math.cos(rad(lat0));
    const KX = k * 111320, KY = 110540;
    const proj = p => { const x = (p[1] - lon0) * KX, y = (p[0] - lat0) * KY; return [x * Math.cos(b) - y * Math.sin(b), x * Math.sin(b) + y * Math.cos(b)]; };
    const P = all.map(proj);
    const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const pad = sat ? 34 : 26;
    const top = sat ? 26 : 0; // room under the course name tab
    const scale = Math.min((hgt - top - pad * 2) / Math.max(maxY - minY, 1), (w - pad * 2) / Math.max(maxX - minX, 1));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const toS = p => [w / 2 + (p[0] - cx) * scale, (hgt + top) / 2 - (p[1] - cy) * scale];
    const line = pts.map(p => toS(proj(p)));
    const d = line.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
    const [tx, ty] = line[0], [bx, by] = line[line.length - 1];
    let meDot = "";
    if (near) { const [mx, my] = toS(proj(me)); meDot = `<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="11" class="me-halo"/><circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="5.5" class="me"/>`; }
    let photo = "";
    if (sat) {
      const B = satBox(h), loc = (lon, lat) => [(lon - lon0) * KX, -(lat - lat0) * KY];
      // Quick tiles first, the sharp photo on top once it arrives. Both are placed in local meters (east, south).
      let tiles = "";
      for (let x = Math.floor(tileX(B.W, TZ)); x <= Math.floor(tileX(B.E, TZ)); x++)
        for (let y = Math.floor(tileY(B.N, TZ)); y <= Math.floor(tileY(B.S, TZ)); y++) {
          const [x0, y0] = loc(tileLon(x, TZ), tileLat(y, TZ)), [x1, y1] = loc(tileLon(x + 1, TZ), tileLat(y + 1, TZ));
          tiles += `<image class="satlo" href="${TILES.replace("{z}", TZ).replace("{y}", y).replace("{x}", x)}" x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${(x1 - x0 + .6).toFixed(1)}" height="${(y1 - y0 + .6).toFixed(1)}" preserveAspectRatio="none"/>`;
        }
      const [sx, sy] = loc(B.W, B.N);
      const cb = Math.cos(b), sb = Math.sin(b);
      const mx = [scale * cb, -scale * sb, scale * sb, scale * cb, w / 2 - cx * scale, (hgt + top) / 2 + cy * scale].map(v => v.toFixed(4)).join(" ");
      photo = `<rect width="${w}" height="${hgt}" class="satbg"/><g class="satg" data-k="${B.url}" transform="matrix(${mx})">${tiles}<image class="sat" href="${B.url}" x="${sx.toFixed(1)}" y="${sy.toFixed(1)}" width="${B.mw.toFixed(1)}" height="${B.mh.toFixed(1)}" preserveAspectRatio="none"/></g><rect width="${w}" height="${hgt}" class="satshade"/>`;
    }
    return `<svg viewBox="0 0 ${w} ${hgt}" class="holesvg${sat ? " withsat" : ""}" role="img" aria-label="Hole map from tee to basket">
      ${photo}<path d="${d}" class="fw" pathLength="1"/><path d="${d}" class="fwline"/>
      <rect x="${(tx - 9).toFixed(1)}" y="${(ty - 5).toFixed(1)}" width="18" height="10" rx="2" class="teepad"/>
      <circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="16" class="ring"/><circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="5" class="pin"/>
      ${meDot}${sat ? `<text x="${w - 8}" y="${hgt - 8}" class="satcredit" text-anchor="end">${SAT_CREDIT}</text>` : ""}</svg>`;
  }

  // A plain photo of the ground around a spot, for headers and list pictures. spanM is north to south.
  function photo(ll, w, h, spanM) {
    const dLat = spanM / 2 / 110540, dLon = spanM * w / h / 2 / (111320 * Math.cos(rad(ll[0])));
    return satImage(ll[1] - dLon, ll[0] - dLat, ll[1] + dLon, ll[0] + dLat, w, h);
  }
  // The same ground from the quick pre-cut tiles, laid out around a point in a square 2r pixels wide (ll at its center).
  // The sharp photo, when asked for, goes on top and fades in if it arrives.
  function mosaic(ll, r, sharpM) {
    const fx = tileX(ll[1], TZ), fy = tileY(ll[0], TZ), e = r / 256;
    let html = "";
    for (let x = Math.floor(fx - e); x <= Math.floor(fx + e); x++)
      for (let y = Math.floor(fy - e); y <= Math.floor(fy + e); y++)
        html += `<img class="tl" alt="" decoding="async" src="${TILES.replace("{z}", TZ).replace("{y}", y).replace("{x}", x)}" style="left:${((x - fx) * 256 + r).toFixed(1)}px;top:${((y - fy) * 256 + r).toFixed(1)}px">`;
    if (sharpM) {
      const mpp = 156543.03392 * Math.cos(rad(ll[0])) / Math.pow(2, TZ), px = sharpM / mpp;
      html += `<img class="ph" alt="" decoding="async" src="${photo(ll, 800, 800, sharpM)}" style="left:${(r - px / 2).toFixed(1)}px;top:${(r - px / 2).toFixed(1)}px;width:${px.toFixed(1)}px;height:${px.toFixed(1)}px">`;
    }
    return html;
  }

  window.PCGeo = { photo, mosaic, dist, bearing, setUnits, getUnits, short, shortU, far, watch, once, current, nearby, holes, place, byName, holeSVG, areaSVG, satLayer, satUrls, SAT_CREDIT };
})();
