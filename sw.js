'use strict';
/* Cache hanya aset aplikasi sendiri. Berita, cuaca, dan terjemahan tidak di-cache di sini;
   data terakhir disimpan aplikasi di localStorage dengan penanda waktu.
   v3.3 perbaikan origin APK + diagnosis terlihat, di atas v3.2 Papago + Naver News di atas v3.1 perbaikan APK (origin appassets + berita native) dan v3.0 UI gabungan Kawan E9 + carousel Apple + ambience Sailfish; berkas inti (index/style/app) network-first agar index.html baru
   tidak pernah tercampur style.css/app.js lama dari cache — campuran itu
   yang membuat tampilan rusak di HP (tombol polos, ikon SVG raksasa).
   Cache hanya cadangan offline. */
var CACHE = 'teman-saenghwal-v17';
/* Hanya aset yang benar-benar ada di repo (teks): ikon PNG tidak ikut
   terpush ke GitHub, dan satu aset 404 membuat cache.addAll gagal total
   sehingga PWA tidak bisa diinstal. Ikon instal memakai icon.svg. */
var ASSETS = ['./index.html', './style.css?v=3.5', './app.js?v=3.5', './manifest.json', './icon.svg'];
var CORE = /\/(index\.html|style\.css|app\.js)$/;
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    /* cache:'reload' menembus cache HTTP dan SW lama: isi cache baru
       dijamin seversi dengan SW ini. */
    return c.addAll(ASSETS.map(function (u) { return new Request(u, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  var isCore = e.request.mode === 'navigate' || CORE.test(url.pathname);
  if (isCore) {
    /* Network-first: versi terbaru selalu menang; cache hanya saat offline. */
    e.respondWith(fetch(e.request).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
        return hit || caches.match('./index.html', { ignoreSearch: true });
      });
    }));
    return;
  }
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
