// Pine & Chain offline cache. Bump VERSION when files change.
const VERSION = "pc-v4";
const SHELL = ["./", "index.html", "styles.css", "app.js", "flight.js", "geo.js", "vendor/leaflet.js", "vendor/leaflet.css", "icons/contours.svg", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "icons/apple-touch-icon.png",
  "fonts/barlow-400.woff2", "fonts/barlow-500.woff2", "fonts/barlow-600.woff2", "fonts/barlowcond-600.woff2", "fonts/barlowcond-700.woff2", "fonts/barlowcond-800.woff2", "fonts/plexmono-500.woff2", "fonts/plexmono-600.woff2"];
self.addEventListener("install", e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  // Show the saved copy at once, and refresh it in the background for next time.
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit || c.match("index.html"));
    return hit || net;
  }));
});
