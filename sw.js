'use strict';
/* Cache hanya aset aplikasi sendiri. Berita, cuaca, dan terjemahan tidak di-cache di sini;
   data terakhir disimpan aplikasi di localStorage dengan penanda waktu. */
var CACHE = 'teman-saenghwal-v7';
/* Hanya aset yang benar-benar ada di repo (teks): ikon PNG tidak ikut
   terpush ke GitHub, dan satu aset 404 membuat cache.addAll gagal total
   sehingga PWA tidak bisa diinstal. Ikon instal memakai icon.svg. */
var ASSETS = ['./index.html', './style.css', './app.js', './manifest.json', './icon.svg'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
    var net = fetch(e.request).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      }
      return res;
    }).catch(function () { return hit; });
    return hit || net;
  }));
});
