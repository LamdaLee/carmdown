// Service worker
// - precaches every screen and its JS/CSS so the app opens without a network
// - network-first for pages (fresh when online), cache-first for hashed static files
// - shows Web Push notifications
// Data itself is cached by the app in IndexedDB (lib/offline-store.ts).
const CACHE = "today-body-v4";
const ROUTES = ["/", "/trends", "/meds", "/journal", "/visits", "/report", "/settings", "/manifest.webmanifest"];

async function precache() {
  const cache = await caches.open(CACHE);
  const assets = new Set();
  for (const route of ROUTES) {
    try {
      const res = await fetch(route, { cache: "no-store" });
      if (!res.ok) continue;
      await cache.put(route, res.clone());
      if (route.endsWith(".webmanifest")) continue;
      const html = await res.text();
      for (const m of html.matchAll(/["'(](\/_next\/static\/[^"')\s]+)/g)) assets.add(m[1].replace(/\\u0026/g, "&"));
    } catch {
      // offline during install: pages are cached as they are visited instead
    }
  }
  await Promise.all(
    [...assets, "/icons/icon-192.png"].map((url) =>
      cache.match(url).then((hit) => hit || fetch(url).then((r) => r.ok && cache.put(url, r)).catch(() => {})),
    ),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    // content-hashed: cache first
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // pages and everything else: network first, fall back to cache
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && req.mode === "navigate") {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(url.pathname, copy));
        }
        return res;
      })
      .catch(() =>
        caches
          .match(req.mode === "navigate" ? url.pathname : req, { ignoreSearch: req.mode === "navigate" })
          .then((hit) => hit || (req.mode === "navigate" ? caches.match("/") : undefined))
          .then((hit) => hit || Response.error()),
      ),
  );
});

// ---------------------------------------------------------------- Web Push
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "오늘의 몸", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "오늘의 몸", {
      body: data.body || "",
      tag: data.tag,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (new URL(w.url).origin === self.location.origin) {
          w.focus();
          return w.navigate(target);
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
