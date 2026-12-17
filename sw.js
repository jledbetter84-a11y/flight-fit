// Pine & Chain offline cache. Bump VERSION when files change.
const VERSION = "pc-v15";
const SHELL = ["./", "index.html", "styles.css", "app.js", "flight.js", "geo.js", "motion.js", "vendor/leaflet.js", "vendor/leaflet.css", "icons/contours.svg", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "icons/apple-touch-icon.png",
  "fonts/barlow-400.woff2", "fonts/barlow-500.woff2", "fonts/barlow-600.woff2", "fonts/barlowcond-600.woff2", "fonts/barlowcond-700.woff2", "fonts/barlowcond-800.woff2"];
// Satellite photos are kept across versions so a course you've seen shows without signal.
const PHOTOS = "pc-photos";
const isPhoto = u => /(^|\.)nationalmap\.gov$/.test(u.hostname);
async function photo(req) {
  const c = await caches.open(PHOTOS), hit = await c.match(req.url);
  if (hit) return hit;
  const res = await fetch(req.url, { mode: "cors", credentials: "omit" });
  if (res.ok) {
    c.put(req.url, res.clone());
    // Keep the newest 600 or so; older ones drop off.
    c.keys().then(ks => { if (ks.length > 650) ks.slice(0, ks.length - 600).forEach(k => c.delete(k)); });
  }
  return res;
}
self.addEventListener("install", e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== PHOTOS).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method === "GET" && isPhoto(url)) { e.respondWith(photo(req).catch(() => fetch(req))); return; }
  if (req.method !== "GET" || url.origin !== location.origin) return;
  const fresh = req.mode === "navigate" || /\.(html|js|css|json|webmanifest)$/.test(url.pathname) || url.pathname.endsWith("/");
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true });
    // App code skips the browser's own 10-minute cache, so a new version shows up the next time the app opens.
    const net = (fresh ? fetch(url.href, { cache: "no-cache", credentials: "same-origin" }) : fetch(req)).then(res => { if (res.ok) c.put(req, res.clone()); return res; });
    if (fresh) {
      // App code and the course list: use the newest copy when there's signal, the saved one when there isn't.
      const slow = new Promise(r => setTimeout(r, 3500)).then(() => hit || net);
      return Promise.race([net, slow]).catch(() => hit || c.match("index.html"));
    }
    // Fonts, icons and map code rarely change: show the saved copy at once.
    return hit || net.catch(() => c.match("index.html"));
  }));
});
