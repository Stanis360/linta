// Service Worker der Geld-App: speichert nur die App-Dateien zwischen. Daten kommen live aus der Datenbank.
const VERSION = "geld-v1";
const DATEIEN = [
  "./", "index.html", "config.js", "app.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png",
  "../css/style.css", "../js/db.js", "../js/ui.js", "../js/geld.js", "../js/papierkorb.js", "../js/sicherung.js",
  "../vendor/supabase.js", "../vendor/jszip.min.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(DATEIEN)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("geld-") && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Netzwerk zuerst (immer neueste Version), Cache nur als Notlösung
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const kopie = res.clone();
        caches.open(VERSION).then((c) => c.put(e.request, kopie));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
