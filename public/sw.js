const CACHE = "station-1";
const MAX_FILES = 400;
const PATIENCE_MS = 4000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("message", (event) => {
  if (Array.isArray(event.data?.keep))
    event.waitUntil(keep(event.data.keep).then(() => event.source.postMessage("kept")));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") event.respondWith(page(event));
  else if (isStatic(url)) event.respondWith(file(request));
});

function isStatic(url) {
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/wasm/");
}

/** The newest page when there is a network, else the last one. The stored copy brings its own security headers. */
async function page(event) {
  const cache = await caches.open(CACHE);
  const stored = await cache.match(event.request);
  const fresh = fetch(event.request).then((response) => {
    if (response.ok && !response.redirected) event.waitUntil(cache.put(event.request, response.clone()));
    return stored && response.status >= 500 ? stored : response;
  });
  if (!stored) return fresh;
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS, stored));
  return Promise.race([fresh.catch(() => stored), late]);
}

/** Built files carry a hash in their name, so a stored copy never becomes wrong. */
async function file(request) {
  const cache = await caches.open(CACHE);
  const stored = await cache.match(request);
  if (stored) return stored;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function keep(urls) {
  const cache = await caches.open(CACHE);
  for (const url of urls) {
    if (isStatic(new URL(url)) && (await cache.match(url))) continue;
    const response = await fetch(url);
    if (response.ok && !response.redirected) await cache.put(url, response);
  }
  const files = (await cache.keys()).filter((request) => isStatic(new URL(request.url)));
  for (const old of files.slice(0, Math.max(0, files.length - MAX_FILES))) await cache.delete(old);
}
