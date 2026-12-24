/* Tiny SW: cache static shell, network-first for everything else.
   SHELL entries resolve relative to THIS script's URL (/static/sw.js):
   "../" is the app page, bare names are sibling files in /static/.
   (Prefixing them with "static/" or using "./" 404'd every entry, so
   addAll failed and no worker ever activated — nothing was installable.) */
const CACHE = "dvb-v105";
const SHELL = ["../", "index.html", "style.css", "color-chart.js", "app.js", "pull-refresh.js", "manifest.webmanifest?v=7", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "devchat-wordmark.png", "devchat-header.png", "fonts/orbitron-700.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  /* API calls must never hit the cache — under the /devin/ proxy prefix the
     path is /devin/api/..., so match "/api/" anywhere in the path. */
  if (e.request.method !== "GET" || url.pathname.includes("/api/")) return;
  /* Navigations always go to the network: a Cloudflare Access bounce must
     reach the browser so reload/"Log in again" lands on the sign-in page.
     Intercepting it used to fall back to the cached shell and look like
     the button did nothing. The app needs the live bridge anyway, so an
     offline-cached page would be an empty chat regardless. */
  if (e.request.mode === "navigate") return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        /* Only cache plain same-origin 200s — a redirect, cross-origin,
           or error response passes through untouched instead of being
           stored under the app URL. */
        if (res.ok && !res.redirected && url.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
