/* Zentra service worker.
 *
 * Online, everything comes straight from the server (network first), so every change you
 * deploy to the website shows up in the browser, the installed web app and the iOS app at once.
 * Offline, the pages and lists a person opened recently are shown from this device's copy,
 * read-only, until the connection is back.
 *
 * Privacy: saved copies are wiped when someone signs out, lands on a sign-in page or
 * switches company, so the next person on the same phone never sees them.
 * Bump VERSION when you change this file.
 */
const VERSION = "zentra-sw-1";
const SHELL = `${VERSION}-shell`;
const PAGES = `${VERSION}-pages`;
const DATA = `${VERSION}-data`;
const PRECACHE = ["/offline.html", "/zentra-mark.png", "/zentra-mark.svg", "/manifest.webmanifest"];
const MAX_PAGES = 60;
const MAX_DATA = 300;
const MAX_BYTES = 5 * 1024 * 1024;

// Never saved: sign-in, live presence, webhooks, the public API, the platform console, client share links.
const NEVER = [/^\/api\/auth\//, /^\/api\/platform\//, /^\/platform(\/|$)/, /^\/api\/presence/, /^\/api\/webhooks\//, /^\/api\/v1\//, /^\/api\/share\//, /^\/share\//, /^\/sw\.js$/];
const SIGN_IN_PAGES = ["/login", "/platform/login"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "zentra:clear") event.waitUntil(clearPersonalData());
});

function clearPersonalData() {
  return Promise.all([caches.delete(PAGES), caches.delete(DATA)]);
}

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

function cacheable(res) {
  if (!res || !res.ok || res.type !== "basic" || res.redirected) return false;
  const cc = res.headers.get("cache-control") || "";
  if (/no-store|private=["']?set-cookie/i.test(cc)) return false;
  const len = Number(res.headers.get("content-length") || 0);
  return len <= MAX_BYTES;
}

async function networkFirst(request, cacheName, max, fallback) {
  try {
    const res = await fetch(request);
    if (res.redirected && SIGN_IN_PAGES.includes(new URL(res.url).pathname)) {
      await clearPersonalData();
    } else if (cacheable(res)) {
      const copy = res.clone();
      caches.open(cacheName).then((c) => c.put(request, copy)).then(() => trim(cacheName, max)).catch(() => {});
    }
    return res;
  } catch (err) {
    const hit = await caches.match(request, { cacheName, ignoreVary: true });
    if (hit) return hit;
    if (fallback) {
      const page = await caches.match(fallback);
      if (page) return page;
    }
    throw err;
  }
}

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (cacheable(res)) {
    const copy = res.clone();
    caches.open(SHELL).then((c) => c.put(request, copy)).catch(() => {});
  }
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;

  // Writes always go to the server. Sign-out, sign-in and company switches wipe the saved copies.
  if (req.method !== "GET") {
    if (/^\/api\/auth\//.test(path) || /(logout|signout|sign-out|switch)/i.test(path)) event.waitUntil(clearPersonalData());
    return;
  }
  if (SIGN_IN_PAGES.includes(path)) {
    event.waitUntil(clearPersonalData());
    return;
  }
  if (NEVER.some((r) => r.test(path))) return;
  if (req.headers.has("range")) return;
  // Next.js client-side navigation payloads: let them fail offline so Next falls back to a full page load.
  if (req.headers.get("rsc") || url.searchParams.has("_rsc")) return;

  if (path.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(req));
    return;
  }
  if (req.mode === "navigate") {
    event.respondWith(networkFirst(req, PAGES, MAX_PAGES, "/offline.html"));
    return;
  }
  if (path.startsWith("/api/")) {
    event.respondWith(networkFirst(req, DATA, MAX_DATA));
    return;
  }
  if (PRECACHE.includes(path) || /\.(?:png|svg|ico|woff2?|css)$/.test(path)) {
    event.respondWith(cacheFirst(req));
  }
});
