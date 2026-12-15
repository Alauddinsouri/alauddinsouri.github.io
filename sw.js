/* Service worker of the portfolio (PWA): opens fast and works offline.
 * - Pages: from the network first (always the newest), from the saved copy when offline.
 * - Code, pictures, fonts, flags, icons: saved after the first visit and served at once.
 * - CV files: served from the saved copy and refreshed in the background.
 * A new version waits until the page asks it to take over ("Refresh" in the notice). */
const VERSION = "20261215221829";
const CACHE = `souri-${VERSION}`;
const CORE = ["/", "/manifest.webmanifest", "/icon.svg", "/icons/icon-192.png", "/icons/icon-512.png", "/alauddin-souri.jpg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.all(CORE.map((url) => cache.add(url).catch(() => undefined))))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("souri-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "take-over") self.skipWaiting();
});

const isAsset = (url) =>
  url.pathname.startsWith("/_next/static/") ||
  url.pathname.startsWith("/flags/") ||
  url.pathname.startsWith("/icons/") ||
  url.pathname.startsWith("/work/") ||
  /\.(?:png|jpe?g|webp|avif|svg|gif|ico|woff2?)$/i.test(url.pathname);

async function fromNetwork(request, timeoutMs) {
  const cache = await caches.open(CACHE);
  try {
    const response = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error("slow")), timeoutMs)),
    ]);
    if (response && response.ok) cache.put(request, response.clone());
    return response;
  } catch (e) {
    const saved = (await cache.match(request, { ignoreSearch: true })) || (request.mode === "navigate" && (await cache.match("/")));
    if (saved) return saved;
    throw e;
  }
}

async function fromCache(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response && response.ok) cache.put(request, response.clone());
  return response;
}

async function savedThenRefresh(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  const fresh = fetch(request)
    .then((response) => {
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => saved);
  return saved || fresh;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // WhatsApp, e-mail and other sites go straight to the network

  if (request.mode === "navigate") {
    event.respondWith(fromNetwork(request, 4000));
  } else if (url.pathname.startsWith("/cv/")) {
    event.respondWith(savedThenRefresh(request));
  } else if (isAsset(url)) {
    event.respondWith(fromCache(request));
  } else {
    event.respondWith(fromNetwork(request, 6000));
  }
});
