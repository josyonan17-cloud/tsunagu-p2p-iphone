"use strict";

const CACHE_NAME = "tsunagu-p2p-v14";
const APP_URL = new URL("Qwen_html_20261209_g6hhmgutg.html", self.registration.scope);
const APP_ASSETS = [
  APP_URL.href,
  new URL("manifest.webmanifest", self.registration.scope).href,
  new URL("icon-180.png", self.registration.scope).href,
  new URL("icon-512.png", self.registration.scope).href
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith("tsunagu-p2p-") && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => {
              cache.put(request, copy.clone());
              cache.put(APP_URL.href, copy);
            });
          }
          return response;
        })
        .catch(() => caches.match(APP_URL.href))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request))
  );
});
