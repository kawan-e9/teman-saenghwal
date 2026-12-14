'use strict';
/* Teman Saenghwal v1.3 — 생활, kehidupan sehari-hari.
   Berita lokal Korea diterjemahkan ke Bahasa Indonesia, wilayah bisa diganti
   di pengaturan (bawaan Daeso/Eumseong/Geumwang).
   Sumber: Google News RSS (Korea) lewat proksi publik berlapis.
   Terjemahan ko->id tanpa kunci, berlapis dan paralel, kartu diperbarui satu
   per satu begitu judulnya jadi: Google gtx -> MyMemory -> Lingva ->
   LibreTranslate publik, cache lokal, fallback kamus kata kunci.
   Klik kartu membuka lembar baca di dalam aplikasi.
   Cuaca dan geocoding: Open-Meteo. Semua tanpa kunci API. */
(function () {
  var APP_VERSION = '1.3';
  var CACHE_KEY = 'teman-senghwal-cache-v1';
  var TRANS_KEY = 'teman-senghwal-terjemahan-v1';
  var WEATHER_KEY = 'teman-senghwal-cuaca-v1';
  var SETTINGS_KEY = 'teman-senghwal-pengaturan-v1';
  /* Kunci lama masa nama Brief Pagi Daeso, dibaca sebagai cadangan migrasi. */
  var OLD_KEYS = { cache: 'brief-pagi-daeso-cache-v1', trans: 'brief-pagi-daeso-terjemahan-v1',
                   weather: 'brief-pagi-daeso-cuaca-v1' };
  function lsGet(key, oldKey) {
    var v = null;
    try { v = localStorage.getItem(key); } catch (e) {}
    if (v == null && oldKey) { try { v = localStorage.getItem(oldKey); } catch (e) {} }
    return v;
  }

  /* ---------- Pengaturan wilayah (universal) ----------
     Wilayah 1 tempat tinggal, wilayah 2 kabupaten/kota induk,
     wilayah 3 tetangga. Kueri wilayah 1 dan 3 digabung dengan nama induk
     agar tidak tertukar wilayah bernama sama di daerah lain. */
  var DEFAULT_SETTINGS = {
    regions: [
      { id: 'wilayah1', label: 'Daeso', ko: '대소읍' },
      { id: 'wilayah2', label: 'Eumseong', ko: '음성군' },
      { id: 'wilayah3', label: 'Geumwang', ko: '금왕읍' }
    ],
    weather: { label: 'Daeso-eup', lat: 36.9678, lon: 127.5428 }
  };
  function cleanText(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 40); }
  function sanitizeSettings(raw) {
    var out = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    if (!raw || typeof raw !== 'object') return out;
    if (Array.isArray(raw.regions)) {
      raw.regions.slice(0, 3).forEach(function (r, i) {
        if (!r) return;
        var label = cleanText(r.label), ko = cleanText(r.ko);
        if (label) out.regions[i].label = label;
        if (ko) out.regions[i].ko = ko;
      });
    }
    if (raw.weather) {
      var lat = Number(raw.weather.lat), lon = Number(raw.weather.lon);
      if (isFinite(lat) && lat >= -90 && lat <= 90 && isFinite(lon) && lon >= -180 && lon <= 180) {
        out.weather = { label: cleanText(raw.weather.label) || out.regions[0].label, lat: lat, lon: lon };
      }
    }
    return out;
  }
  function loadSettings() {
    try { return sanitizeSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null')); }
    catch (e) { return sanitizeSettings(null); }
  }
  var settings = loadSettings();
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {}
  }
  function regionById(id) {
    for (var i = 0; i < settings.regions.length; i++) if (settings.regions[i].id === id) return settings.regions[i];
    return settings.regions[1];
  }
  function regionLabel(id) { return regionById(id).label; }
  /* Inti nama Korea untuk deteksi di judul: 대소읍 -> 대소, 음성군 -> 음성. */
  function coreKo(ko) {
    var token = cleanText(ko).split(/\s+/).pop() || '';
    var core = token.replace(/(읍|면|동|구|시|군|리)$/, '');
    return core.length >= 2 ? core : token;
  }
  function regionQuery(region) {
    var parent = settings.regions[1];
    if (region.id === parent.id) return region.ko;
    if (region.ko.indexOf(coreKo(parent.ko)) >= 0) return region.ko;
    return parent.ko + ' ' + region.ko;
  }
  function buildFeeds() {
    var r1 = settings.regions[0], r2 = settings.regions[1], r3 = settings.regions[2];
    return [
      { id: 'wilayah1', region: 'wilayah1', label: r1.label, query: regionQuery(r1) + ' when:7d' },
      { id: 'wilayah3', region: 'wilayah3', label: r3.label, query: regionQuery(r3) + ' when:7d' },
      { id: 'wilayah2', region: 'wilayah2', label: r2.label, query: regionQuery(r2) + ' when:3d' },
      { id: 'keselamatan', region: 'wilayah2', label: 'Keselamatan ' + r2.label,
        query: r2.ko + ' (화재 OR 소방 OR 사고) when:7d' },
      { id: 'sipil-acara', region: 'wilayah2', label: 'Acara & sipil ' + r2.label,
        query: r2.ko + ' (행사 OR 축제 OR 군청 OR 도로 OR 버스 OR 날씨) when:7d' }
    ];
  }
  var FEEDS = buildFeeds();
  var CAT_LABEL = {
    keselamatan: 'Kebakaran & keselamatan', lokal: 'Berita lokal', cuaca: 'Cuaca & peringatan',
    acara: 'Acara', jalan: 'Jalan & transit', sipil: 'Sipil'
  };

  /* Kamus istilah lokal: deteksi kategori + ringkasan Indonesia yang jujur.
     Ini bukan terjemahan kalimat, hanya kata kunci yang benar-benar ada di judul. */
  var KEYWORDS = [
    ['화재', 'kebakaran', 'keselamatan'], ['불이', 'api/kebakaran', 'keselamatan'],
    ['소방', 'pemadam kebakaran', 'keselamatan'], ['진화', 'pemadaman api', 'keselamatan'],
    ['사고', 'kecelakaan', 'keselamatan'], ['사망', 'meninggal dunia', 'keselamatan'],
    ['숨져', 'meninggal dunia', 'keselamatan'], ['부상', 'luka-luka', 'keselamatan'],
    ['대피', 'evakuasi', 'keselamatan'], ['경찰', 'polisi', 'keselamatan'],
    ['지게차', 'forklift', 'keselamatan'], ['공장', 'pabrik', 'lokal'],
    ['날씨', 'cuaca', 'cuaca'], ['한파', 'gelombang dingin', 'cuaca'],
    ['폭설', 'salju lebat', 'cuaca'], ['눈', 'salju', 'cuaca'], ['비', 'hujan', 'cuaca'],
    ['기온', 'suhu udara', 'cuaca'], ['주의보', 'peringatan cuaca', 'cuaca'],
    ['경보', 'peringatan serius', 'cuaca'], ['미세먼지', 'debu halus', 'cuaca'],
    ['행사', 'acara', 'acara'], ['축제', 'festival', 'acara'], ['공연', 'pertunjukan', 'acara'],
    ['전시', 'pameran', 'acara'], ['개최', 'diselenggarakan', 'acara'],
    ['도로', 'jalan', 'jalan'], ['버스', 'bus', 'jalan'], ['교통', 'lalu lintas', 'jalan'],
    ['공사', 'pekerjaan konstruksi', 'jalan'], ['통제', 'pembatasan/pengaturan', 'jalan'],
    ['군청', 'kantor kabupaten', 'sipil'], ['군수', 'bupati', 'sipil'],
    ['주민', 'warga', 'sipil'], ['지원', 'bantuan/dukungan', 'sipil'],
    ['예산', 'anggaran', 'sipil'], ['사업', 'proyek/program', 'sipil'],
    ['개장', 'pembukaan', 'lokal'], ['오픈', 'pembukaan', 'lokal'],
    ['주택', 'rumah', 'lokal'], ['아파트', 'apartemen', 'lokal'],
    ['시장', 'pasar', 'lokal'], ['학교', 'sekolah', 'lokal'], ['병원', 'rumah sakit', 'lokal']
  ];
  var CAT_PRIORITY = ['keselamatan', 'cuaca', 'jalan', 'acara', 'sipil', 'lokal'];

  var state = { items: [], region: 'semua', cat: 'semua', updatedAt: null, fromCache: false, feedLog: [] };
  var els = {};
  ['list', 'status', 'refresh', 'clock', 'today', 'net-badge', 'w-temp', 'w-desc', 'w-detail', 'source-status',
   'eyebrow', 'weather-place', 'weather-current', 'weather-search', 'weather-search-btn', 'weather-results',
   'weather-lat', 'weather-lon', 'settings-save', 'settings-reset', 'settings-status',
   'r1-label', 'r1-ko', 'r2-label', 'r2-ko', 'r3-label', 'r3-ko',
   'reader', 'reader-backdrop', 'reader-close', 'reader-tags', 'reader-title', 'reader-original',
   'reader-meta', 'reader-summary', 'reader-desc-wrap', 'reader-desc', 'reader-desc-original',
   'reader-desc-status', 'reader-source', 'reader-google']
    .forEach(function (id) { els[id] = document.getElementById(id); });

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function safeUrl(u) {
    try { var x = new URL(u); return (x.protocol === 'http:' || x.protocol === 'https:') ? x.href : '#'; }
    catch (e) { return '#'; }
  }
  function stripHtml(s) {
    var d = document.createElement('div'); d.innerHTML = String(s || '');
    return (d.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function timeoutFetch(url, ms, options) {
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, ms || 9000) : null;
    var opts = options || {};
    if (ctl) opts.signal = ctl.signal;
    return fetch(url, opts).then(function (r) {
      if (t) clearTimeout(t);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r;
    }, function (e) { if (t) clearTimeout(t); throw e; });
  }
  function feedUrl(query) {
    return 'https://news.google.com/rss/search?q=' + encodeURIComponent(query) + '&hl=ko&gl=KR&ceid=KR:ko';
  }

  /* ---------- Pengambilan RSS berlapis ---------- */
  function parseXmlItems(xmlText, feed) {
    var doc = new DOMParser().parseFromString(xmlText, 'text/xml');
    if (doc.querySelector('parsererror')) throw new Error('XML tidak sah');
    var nodes = doc.querySelectorAll('item');
    var out = [];
    nodes.forEach(function (n) {
      function txt(sel) { var e = n.querySelector(sel); return e ? e.textContent.trim() : ''; }
      out.push(normalize({
        title: txt('title'), link: txt('link'), pubDate: txt('pubDate'),
        description: txt('description'), source: txt('source')
      }, feed));
    });
    return out.filter(Boolean);
  }
  function fetchFeed(feed) {
    var rss = feedUrl(feed.query);
    var attempts = [
      { name: 'rss2json', run: function () {
          return timeoutFetch('https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(rss))
            .then(function (r) { return r.json(); })
            .then(function (j) {
              if (!j || j.status !== 'ok' || !Array.isArray(j.items)) throw new Error('rss2json bukan ok');
              return j.items.map(function (it) {
                return normalize({ title: it.title, link: it.link, pubDate: it.pubDate,
                  description: it.description, source: '' }, feed);
              }).filter(Boolean);
            });
        } },
      { name: 'AllOrigins', run: function () {
          return timeoutFetch('https://api.allorigins.win/raw?url=' + encodeURIComponent(rss))
            .then(function (r) { return r.text(); })
            .then(function (t) { return parseXmlItems(t, feed); });
        } },
      { name: 'Codetabs', run: function () {
          return timeoutFetch('https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(rss))
            .then(function (r) { return r.text(); })
            .then(function (t) { return parseXmlItems(t, feed); });
        } },
      { name: 'cors.dev', run: function () {
          return timeoutFetch('https://proxy.cors.dev/' + rss)
            .then(function (r) { return r.text(); })
            .then(function (t) { return parseXmlItems(t, feed); });
        } }
    ];
    var errors = [];
    function tryNext(i) {
      if (i >= attempts.length) throw new Error(errors.join('; '));
      return attempts[i].run().then(function (items) {
        if (!items.length) throw new Error('kosong');
        state.feedLog.push(feed.label + ': berhasil lewat ' + attempts[i].name + ' (' + items.length + ' berita)');
        return items;
      }).catch(function (e) {
        errors.push(attempts[i].name + ' gagal (' + (e && e.message ? e.message : e) + ')');
        return tryNext(i + 1);
      });
    }
    return tryNext(0).catch(function (e) {
      state.feedLog.push(feed.label + ': semua jalur gagal — ' + e.message);
      return [];
    });
  }

  function detectRegion(text, fallback) {
    /* Wilayah spesifik dulu, induk terakhir, agar berita desa tidak tertelan kabupaten. */
    var order = [settings.regions[0], settings.regions[2], settings.regions[1]];
    for (var i = 0; i < order.length; i++) {
      var core = coreKo(order[i].ko);
      if (core && text.indexOf(core) >= 0) return order[i].id;
    }
    return fallback || 'wilayah2';
  }
  function detectKeywords(text) {
    var found = [], cats = {};
    KEYWORDS.forEach(function (k) {
      if (text.indexOf(k[0]) >= 0 && found.indexOf(k[1]) < 0) { found.push(k[1]); cats[k[2]] = true; }
    });
    var cat = 'lokal';
    for (var i = 0; i < CAT_PRIORITY.length; i++) if (cats[CAT_PRIORITY[i]]) { cat = CAT_PRIORITY[i]; break; }
    return { words: found.slice(0, 5), cat: cat };
  }
  function splitSource(title, source) {
    var t = stripHtml(title), src = stripHtml(source || '');
    var m = t.match(/^(.*)\s[-–]\s([^-–]{2,40})$/);
    if (m && /[\uac00-\ud7a3A-Za-z]/.test(m[2])) { if (!src) src = m[2].trim(); t = m[1].trim(); }
    return { title: t, source: src || 'Google News' };
  }
  function normalize(raw, feed) {
    if (!raw || !raw.title || !raw.link) return null;
    var parts = splitSource(raw.title, raw.source);
    var desc = stripHtml(raw.description || '');
    if (desc === parts.title) desc = '';
    var text = parts.title + ' ' + desc;
    var kw = detectKeywords(text);
    var date = raw.pubDate ? new Date(raw.pubDate) : null;
    return {
      titleKo: parts.title, source: parts.source, link: safeUrl(raw.link),
      date: (date && !isNaN(date)) ? date.toISOString() : null,
      descKo: desc.slice(0, 280), region: detectRegion(text, feed.region),
      cat: kw.cat, keywords: kw.words, titleId: null, descId: null,
      transState: 'menunggu', transNote: 'Menerjemahkan judul…'
    };
  }
  function dedupe(items) {
    var seen = {}, out = [];
    items.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
    items.forEach(function (it) {
      var key = it.titleKo.replace(/\s+/g, '').slice(0, 80);
      if (seen[key]) return;
      seen[key] = true; out.push(it);
    });
    return out.slice(0, 80);
  }

  /* ---------- Terjemahan berlapis + cache + fallback kamus ----------
     Akar masalah v1.2 di lapangan: hanya MyMemory (kuota anonim 5.000
     karakter/hari per IP, mudah habis di IP bersama operator), diterjemahkan
     BERURUTAN satu per satu, dan layar baru diperbarui setelah semua selesai,
     sehingga judul generik "Berita lokal · …" + "Terjemahan menyusul"
     bertahan lama. Sekarang: beberapa penyedia tanpa kunci dicoba berurutan
     per judul, 5 judul jalan paralel, dan tiap kartu diperbarui begitu
     judulnya jadi. Penyedia yang gagal 3 kali beruntun dimatikan untuk sesi
     ini (circuit breaker) agar tidak membuang waktu di antrean berikutnya. */
  function loadTransCache() {
    try { return JSON.parse(lsGet(TRANS_KEY, OLD_KEYS.trans) || '{}'); } catch (e) { return {}; }
  }
  function saveTransCache(c) {
    try {
      var keys = Object.keys(c);
      if (keys.length > 400) keys.slice(0, keys.length - 400).forEach(function (k) { delete c[k]; });
      localStorage.setItem(TRANS_KEY, JSON.stringify(c));
    } catch (e) { /* cache penuh: abaikan */ }
  }
  function hangulRatio(s) {
    var hangul = (String(s).match(/[\uac00-\ud7a3]/g) || []).length;
    return hangul / Math.max(1, String(s).length);
  }
  function validTranslation(t, source) {
    t = stripHtml(t || '').trim();
    if (!t || t === source) return null;
    if (/QUERY LENGTH|INVALID|QUOTA|MYMEMORY WARNING|YOU USED ALL|TOO MANY REQUESTS/i.test(t)) return null;
    /* Nama tempat Korea boleh tersisa, tetapi hasil harus dominan Latin. */
    if (!/[A-Za-z]{3,}/.test(t) || hangulRatio(t) > 0.5) return null;
    return t;
  }
  var TRANS_PROVIDERS = [
    { id: 'google', label: 'Google Translate', run: function (text) {
        /* Endpoint gtx tanpa kunci, CORS terbuka di Chromium. Tidak resmi,
           bisa dibatasi Google sewaktu-waktu, karena itu berlapis di bawah. */
        var url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=ko&tl=id&dt=t&q=' +
          encodeURIComponent(text);
        return timeoutFetch(url, 7000).then(function (r) { return r.json(); }).then(function (j) {
          if (!j || !Array.isArray(j[0])) throw new Error('format google');
          return j[0].map(function (seg) { return seg && seg[0] ? seg[0] : ''; }).join('');
        });
      } },
    { id: 'mymemory', label: 'MyMemory', run: function (text) {
        var url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text.slice(0, 160)) +
          '&langpair=' + encodeURIComponent('ko|id');
        return timeoutFetch(url, 7000).then(function (r) { return r.json(); }).then(function (j) {
          /* MyMemory menjawab HTTP 200 juga saat kuota habis; status ada di body. */
          if (!j || Number(j.responseStatus) !== 200) {
            throw new Error('mymemory status ' + (j && j.responseStatus));
          }
          return j.responseData && j.responseData.translatedText;
        });
      } },
    { id: 'lingva', label: 'Lingva', run: function (text) {
        var hosts = ['https://lingva.ml', 'https://translate.plausibility.cloud'];
        function tryHost(i) {
          if (i >= hosts.length) throw new Error('lingva semua gagal');
          return timeoutFetch(hosts[i] + '/api/v1/ko/id/' + encodeURIComponent(text), 7000)
            .then(function (r) { return r.json(); })
            .then(function (j) {
              if (!j || !j.translation) throw new Error('format lingva');
              return j.translation;
            })
            .catch(function () { return tryHost(i + 1); });
        }
        return tryHost(0);
      } },
    { id: 'libre', label: 'LibreTranslate', run: function (text) {
        /* Instans publik tanpa kunci; libretranslate.com sendiri berbayar. */
        var hosts = ['https://libretranslate.de', 'https://translate.argosopentech.com',
                     'https://lt.vern.cc', 'https://translate.terraprint.co'];
        function tryHost(i) {
          if (i >= hosts.length) throw new Error('libre semua gagal');
          return timeoutFetch(hosts[i] + '/translate', 7000, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ q: text, source: 'ko', target: 'id', format: 'text' })
          }).then(function (r) { return r.json(); }).then(function (j) {
            if (!j || !j.translatedText) throw new Error('format libre');
            return j.translatedText;
          }).catch(function () { return tryHost(i + 1); });
        }
        return tryHost(0);
      } }
  ];
  var providerFails = {};
  function translateText(text, cache) {
    var hit = cache[text];
    if (hit) {
      var cached = (typeof hit === 'string') ? { text: hit, provider: 'cache' } : hit;
      if (cached && cached.text) return Promise.resolve(cached);
    }
    function tryProvider(i) {
      if (i >= TRANS_PROVIDERS.length) throw new Error('semua penyedia terjemahan gagal');
      var p = TRANS_PROVIDERS[i];
      if ((providerFails[p.id] || 0) >= 3) return tryProvider(i + 1);
      return p.run(text).then(function (raw) {
        var t = validTranslation(raw, text);
        if (!t) throw new Error(p.id + ' hasil tidak sah');
        providerFails[p.id] = 0;
        var out = { text: t, provider: p.label };
        cache[text] = out; saveTransCache(cache);
        return out;
      }).catch(function () {
        providerFails[p.id] = (providerFails[p.id] || 0) + 1;
        return tryProvider(i + 1);
      });
    }
    /* Promise.resolve().then agar lemparan sinkron saat semua penyedia kena
       circuit breaker menjadi rejected promise, bukan uncaught error. */
    return Promise.resolve().then(function () { return tryProvider(0); });
  }
  var saveCacheTimer = null;
  function saveCacheSoon() {
    if (saveCacheTimer) return;
    saveCacheTimer = setTimeout(function () { saveCacheTimer = null; saveCache(); }, 600);
  }
  function translateItems(items) {
    var cache = loadTransCache();
    var queue = items.filter(function (it) { return !it.titleId; }).slice(0, 40);
    queue.forEach(function (it) { it.transState = 'menunggu'; it.transNote = 'Menerjemahkan judul…'; });
    var idx = 0, okCount = 0;
    function worker() {
      if (idx >= queue.length) return Promise.resolve();
      var it = queue[idx++];
      return translateText(it.titleKo, cache).then(function (out) {
        it.titleId = out.text; it.transState = 'ok';
        it.transNote = 'Terjemahan mesin ' + out.provider;
        okCount++;
      }).catch(function () {
        it.titleId = null; it.transState = 'gagal';
        it.transNote = 'Terjemahan mesin gagal — ringkasan kata kunci, judul asli Korea di bawah';
      }).then(function () {
        updateCard(it); updateReader(it); saveCacheSoon();
        return worker();
      });
    }
    var workers = [];
    for (var w = 0; w < Math.min(5, queue.length); w++) workers.push(worker());
    return Promise.all(workers).then(function () { saveCache(); return okCount; });
  }
  function keywordSummary(it) {
    var bits = [CAT_LABEL[it.cat], regionLabel(it.region)];
    if (it.keywords.length) bits.push('kata kunci: ' + it.keywords.join(', '));
    return bits.join(' · ') + '. Judul asli Korea tampil di kartu; buka tautan untuk isi lengkap.';
  }

  /* ---------- Cuaca Open-Meteo + langit ---------- */
  var WMO = { 0: 'cerah', 1: 'sebagian cerah', 2: 'berawan sebagian', 3: 'berawan', 45: 'berkabut', 48: 'kabut membeku',
    51: 'gerimis ringan', 53: 'gerimis', 55: 'gerimis lebat', 61: 'hujan ringan', 63: 'hujan', 65: 'hujan lebat',
    66: 'hujan membeku', 67: 'hujan membeku lebat', 71: 'salju ringan', 73: 'salju', 75: 'salju lebat', 77: 'butiran salju',
    80: 'hujan sesaat ringan', 81: 'hujan sesaat', 82: 'hujan sesaat lebat', 85: 'salju sesaat', 86: 'salju sesaat lebat',
    95: 'badai petir', 96: 'badai petir beres', 99: 'badai petir beres lebat' };
  var weatherCode = null;
  function showWeather(w, note) {
    weatherCode = w.code;
    els['w-temp'].textContent = Math.round(w.temp) + '°C';
    els['w-desc'].textContent = WMO[w.code] || 'cuaca tidak dikenal';
    els['w-detail'].textContent = 'Terasa ' + Math.round(w.feels) + '°C · hari ini ' + Math.round(w.min) + '–' +
      Math.round(w.max) + '°C · angin ' + Math.round(w.wind) + ' km/jam · ' + note;
    drawSky();
  }
  function loadWeather() {
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + settings.weather.lat + '&longitude=' + settings.weather.lon +
      '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m' +
      '&daily=temperature_2m_max,temperature_2m_min&timezone=Asia%2FSeoul&forecast_days=1';
    return timeoutFetch(url, 8000).then(function (r) { return r.json(); }).then(function (j) {
      var w = { temp: j.current.temperature_2m, feels: j.current.apparent_temperature, code: j.current.weather_code,
        wind: j.current.wind_speed_10m, max: j.daily.temperature_2m_max[0], min: j.daily.temperature_2m_min[0],
        at: new Date().toISOString() };
      try { localStorage.setItem(WEATHER_KEY, JSON.stringify(w)); } catch (e) {}
      showWeather(w, 'Open-Meteo, baru diambil');
    }).catch(function () {
      try {
        var w = JSON.parse(lsGet(WEATHER_KEY, OLD_KEYS.weather) || 'null');
        if (w) { showWeather(w, 'Open-Meteo, dari cache ' + fmtTime(w.at)); return; }
      } catch (e) {}
      els['w-desc'].textContent = 'cuaca belum terambil';
      els['w-detail'].textContent = 'Periksa koneksi, lalu muat ulang. Sumber: Open-Meteo';
    });
  }

  function drawSky() {
    var c = document.getElementById('sky'); if (!c) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = innerWidth * dpr; c.height = innerHeight * dpr;
    var x = c.getContext('2d'); x.scale(dpr, dpr);
    var now = new Date(), mins = now.getHours() * 60 + now.getMinutes();
    var month = now.getMonth();
    var sunrise = (month === 11 || month === 0) ? 7 * 60 + 36 : (month >= 5 && month <= 7) ? 5 * 60 + 12 : 6 * 60 + 18;
    var sunset = (month === 11 || month === 0) ? 17 * 60 + 18 : (month >= 5 && month <= 7) ? 19 * 60 + 48 : 18 * 60 + 12;
    var day = mins >= sunrise && mins <= sunset;
    var g = x.createLinearGradient(0, 0, 0, innerHeight);
    if (day) { g.addColorStop(0, '#7fb2dd'); g.addColorStop(.55, '#c8ddef'); g.addColorStop(1, '#eef3f7'); }
    else if (mins > sunset && mins < sunset + 70) { g.addColorStop(0, '#33456e'); g.addColorStop(.6, '#8a6a7a'); g.addColorStop(1, '#d9a06b'); }
    else { g.addColorStop(0, '#081426'); g.addColorStop(.6, '#10233d'); g.addColorStop(1, '#1b3350'); }
    x.fillStyle = g; x.fillRect(0, 0, innerWidth, innerHeight);
    var p = day ? (mins - sunrise) / (sunset - sunrise) : ((mins - sunset + 1440) % 1440) / 720;
    var sx = innerWidth * (0.12 + 0.76 * Math.min(1, Math.max(0, p)));
    var sy = innerHeight * (0.34 - 0.22 * Math.sin(Math.PI * Math.min(1, Math.max(0, p))));
    if (day) {
      x.fillStyle = 'rgba(255,214,110,.95)'; x.beginPath(); x.arc(sx, sy, 30, 0, 7); x.fill();
      x.fillStyle = 'rgba(255,214,110,.25)'; x.beginPath(); x.arc(sx, sy, 52, 0, 7); x.fill();
    } else {
      x.fillStyle = '#f3ead2'; x.beginPath(); x.arc(sx, sy, 22, 0, 7); x.fill();
      x.fillStyle = 'rgba(16,35,61,.9)'; x.beginPath(); x.arc(sx + 10, sy - 6, 19, 0, 7); x.fill();
      x.fillStyle = 'rgba(255,255,255,.85)';
      for (var i = 0; i < 70; i++) {
        var px = (i * 137.5) % innerWidth, py = (i * 89.3) % (innerHeight * .65);
        x.fillRect(px, py, 1.6, 1.6);
      }
    }
    var rainy = weatherCode != null && ((weatherCode >= 51 && weatherCode <= 67) || (weatherCode >= 80 && weatherCode <= 82) || weatherCode >= 95);
    var snowy = weatherCode != null && ((weatherCode >= 71 && weatherCode <= 77) || weatherCode === 85 || weatherCode === 86);
    if (rainy || snowy) {
      x.strokeStyle = 'rgba(255,255,255,.45)'; x.fillStyle = 'rgba(255,255,255,.8)'; x.lineWidth = 1.2;
      for (var j = 0; j < 90; j++) {
        var rx = (j * 71.7) % innerWidth, ry = (j * 53.9) % innerHeight;
        if (snowy) { x.beginPath(); x.arc(rx, ry, 2, 0, 7); x.fill(); }
        else { x.beginPath(); x.moveTo(rx, ry); x.lineTo(rx - 4, ry + 13); x.stroke(); }
      }
    }
  }

  /* ---------- Render ---------- */
  function fmtTime(iso) {
    if (!iso) return 'waktu tidak diketahui';
    var d = new Date(iso), now = new Date();
    var diff = Math.round((now - d) / 60000);
    var jam = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' });
    var tgl = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Seoul' });
    if (diff >= 0 && diff < 60) return diff <= 1 ? 'baru saja · ' + jam + ' KST' : diff + ' menit lalu · ' + jam + ' KST';
    if (diff >= 60 && diff < 1440) return Math.floor(diff / 60) + ' jam lalu · ' + jam + ' KST';
    return tgl + ' · ' + jam + ' KST';
  }
  function isToday(iso) {
    if (!iso) return false;
    var f = function (d) { return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }); };
    return f(new Date(iso)) === f(new Date());
  }
  function filtered() {
    return state.items.filter(function (it) {
      return (state.region === 'semua' || it.region === state.region) &&
             (state.cat === 'semua' || it.cat === state.cat);
    });
  }
  function cardTitle(it) {
    return it.titleId || keywordSummary(it).split('. ')[0];
  }
  function cardHtml(it, idx) {
    var googleTrans = 'https://translate.google.com/?sl=ko&tl=id&op=translate&text=' + encodeURIComponent(it.titleKo);
    return '<article class="card" data-idx="' + idx + '" tabindex="0" role="button" ' +
      'aria-label="Baca terjemahan: ' + esc(cardTitle(it)) + '">' +
      '<div class="card-top"><span class="tag region">' + esc(regionLabel(it.region)) + (isToday(it.date) ? ' · hari ini' : '') + '</span>' +
      '<span class="tag' + (it.cat === 'keselamatan' ? ' danger' : '') + '">' + esc(CAT_LABEL[it.cat]) + '</span></div>' +
      '<h2 class="card-title">' + esc(cardTitle(it)) + '</h2>' +
      '<p class="original" lang="ko">' + esc(it.titleKo) + '</p>' +
      '<p class="summary card-summary">' + esc(it.titleId ? keywordSummary(it)
        : 'Judul di atas adalah ringkasan kata kunci, bukan terjemahan kalimat penuh.') + '</p>' +
      '<div class="meta"><span>' + esc(it.source) + '</span><span>' + esc(fmtTime(it.date)) + '</span>' +
      '<span class="card-trans">' + esc(it.transNote || 'Menerjemahkan judul…') + '</span></div>' +
      '<div class="actions"><button type="button" class="read-btn" data-read="' + idx + '">Baca di sini</button>' +
      '<a class="secondary" href="' + esc(it.link) + '" target="_blank" rel="noopener noreferrer">Berita asli</a>' +
      '<a class="secondary small" href="' + esc(googleTrans) + '" target="_blank" rel="noopener noreferrer">Google Translate</a></div>' +
      '</article>';
  }
  /* Perbarui satu kartu di tempat, tanpa render ulang seluruh daftar,
     agar posisi gulir tidak melompat saat terjemahan masuk satu per satu. */
  function updateCard(it) {
    var idx = state.items.indexOf(it);
    var card = els.list.querySelector('[data-idx="' + idx + '"]');
    if (!card) return;
    var title = card.querySelector('.card-title');
    if (title) title.textContent = cardTitle(it);
    var summary = card.querySelector('.card-summary');
    if (summary) summary.textContent = it.titleId ? keywordSummary(it)
      : 'Judul di atas adalah ringkasan kata kunci, bukan terjemahan kalimat penuh.';
    var note = card.querySelector('.card-trans');
    if (note) note.textContent = it.transNote || '';
    card.setAttribute('aria-label', 'Baca terjemahan: ' + cardTitle(it));
  }

  /* ---------- Lembar baca di dalam aplikasi ---------- */
  var readerItem = null;
  function openReader(idx) {
    var it = state.items[idx];
    if (!it) return;
    readerItem = it;
    fillReader(it);
    els.reader.hidden = false;
    els['reader-backdrop'].hidden = false;
    document.body.classList.add('reader-open');
    els['reader-close'].focus();
    /* Deskripsi RSS diterjemahkan saat lembar dibuka, bila ada dan beda judul. */
    if (it.descKo && !it.descId && it.descKo !== it.titleKo) {
      els['reader-desc-status'].textContent = 'Menerjemahkan ringkasan…';
      translateText(it.descKo.slice(0, 280), loadTransCache()).then(function (out) {
        it.descId = out.text; saveCacheSoon();
        if (readerItem === it) fillReader(it);
      }).catch(function () {
        if (readerItem === it) {
          els['reader-desc-status'].textContent =
            'Ringkasan belum bisa diterjemahkan mesin; teks asli Korea tampil di bawah.';
        }
      });
    }
  }
  function fillReader(it) {
    els['reader-tags'].innerHTML =
      '<span class="tag region">' + esc(regionLabel(it.region)) + (isToday(it.date) ? ' · hari ini' : '') + '</span>' +
      '<span class="tag' + (it.cat === 'keselamatan' ? ' danger' : '') + '">' + esc(CAT_LABEL[it.cat]) + '</span>';
    els['reader-title'].textContent = cardTitle(it);
    els['reader-original'].textContent = it.titleKo;
    els['reader-meta'].textContent = it.source + ' · ' + fmtTime(it.date) + ' · ' +
      (it.transNote || 'Menerjemahkan judul…');
    els['reader-summary'].textContent = keywordSummary(it);
    var hasDesc = !!(it.descKo && it.descKo !== it.titleKo);
    els['reader-desc-wrap'].hidden = !hasDesc;
    if (hasDesc) {
      els['reader-desc'].textContent = it.descId || '';
      els['reader-desc-original'].textContent = it.descKo;
      els['reader-desc-status'].textContent = it.descId
        ? 'Ringkasan dari RSS, terjemahan mesin. Isi lengkap ada di berita asli.'
        : 'Ringkasan dari RSS; terjemahannya menyusul di sini.';
    }
    els['reader-source'].href = it.link;
    els['reader-google'].href = 'https://translate.google.com/?sl=ko&tl=id&op=translate&text=' +
      encodeURIComponent(it.titleKo);
  }
  function updateReader(it) {
    if (readerItem === it && !els.reader.hidden) fillReader(it);
  }
  function closeReader() {
    readerItem = null;
    els.reader.hidden = true;
    els['reader-backdrop'].hidden = true;
    document.body.classList.remove('reader-open');
  }

  function render() {
    var items = filtered();
    var regionName = state.region === 'semua' ? 'Semua wilayah' : regionLabel(state.region) + ' hari ini';
    if (!state.items.length) {
      els.list.innerHTML = '<div class="empty"><h2>Berita belum terambil</h2>' +
        '<p>Semua jalur sumber gagal atau koneksi sedang tidak ada. Ini bukan berarti tidak ada berita — ' +
        'aplikasi tidak mengarang isi. Periksa koneksi lalu tekan tombol muat ulang. ' +
        'Bila sebelumnya pernah berhasil, berita terakhir akan tampil dari cache dengan penanda waktunya.</p></div>';
    } else if (!items.length) {
      els.list.innerHTML = '<div class="empty"><h2>Tidak ada berita pada saringan ini</h2>' +
        '<p>' + esc(regionName) + (state.cat !== 'semua' ? ' · ' + esc(CAT_LABEL[state.cat]) : '') +
        ' belum ada berita yang cocok dari sumber yang terambil. Coba wilayah Semua atau kategori lain. ' +
        'Berita wilayah kecil memang tidak terbit setiap hari.</p></div>';
    } else {
      els.list.innerHTML = items.map(function (it) {
        return cardHtml(it, state.items.indexOf(it));
      }).join('');
    }
    var when = state.updatedAt ? fmtTime(state.updatedAt) : 'belum pernah';
    els.status.textContent = state.items.length
      ? items.length + ' berita tampil · ' + regionName + ' · diperbarui ' + when +
        (state.fromCache ? ' · dari cache HP (offline/gagal ambil)' : ' · baru diambil')
      : 'Belum ada berita yang tampil · percobaan terakhir ' + when;
    els['source-status'].textContent = state.feedLog.length ? state.feedLog.join('\n') : 'Belum ada catatan pengambilan.';
    els['net-badge'].textContent = navigator.onLine ? (state.fromCache ? 'Cache lokal' : 'Online') : 'Offline — cache lokal';
    els['net-badge'].className = 'badge' + (navigator.onLine ? '' : ' offline');
  }

  function saveCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ items: state.items, updatedAt: state.updatedAt }));
    } catch (e) { /* abaikan */ }
  }
  function loadCache() {
    try {
      var c = JSON.parse(lsGet(CACHE_KEY, OLD_KEYS.cache) || 'null');
      if (c && Array.isArray(c.items) && c.items.length) {
        var oldRegion = { daeso: 'wilayah1', eumseong: 'wilayah2', geumwang: 'wilayah3' };
        c.items.forEach(function (it) { if (oldRegion[it.region]) it.region = oldRegion[it.region]; });
        state.items = c.items; state.updatedAt = c.updatedAt; state.fromCache = true;
        return true;
      }
    } catch (e) {}
    return false;
  }

  function refresh() {
    FEEDS = buildFeeds();
    els.refresh.classList.add('spinning');
    els.status.textContent = 'Mengambil berita terbaru dari sumber Korea…';
    state.feedLog = [];
    loadWeather();
    return Promise.all(FEEDS.map(fetchFeed)).then(function (groups) {
      var all = dedupe([].concat.apply([], groups));
      if (!all.length) {
        if (!loadCache()) { state.items = []; state.fromCache = false; }
        state.updatedAt = state.updatedAt || new Date().toISOString();
        render();
        /* Berita cache yang judulnya belum diterjemahkan dicoba lagi. */
        return translateItems(state.items);
      }
      state.items = all; state.fromCache = false; state.updatedAt = new Date().toISOString();
      render();
      /* Kartu diperbarui satu per satu di translateItems; render akhir hanya
         menyegarkan baris status, bukan menunggu semua judul selesai. */
      return translateItems(state.items).then(function () { saveCache(); render(); });
    }).catch(function () {
      if (!loadCache()) state.items = [];
      render();
    }).then(function () { els.refresh.classList.remove('spinning'); });
  }

  function tickClock() {
    var now = new Date();
    els.clock.textContent = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' }) + ' KST';
    els.today.textContent = now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Seoul' });
  }


  /* ---------- Pengaturan wilayah: UI dan geocoding ---------- */
  function applySettingsToUi() {
    els.eyebrow.textContent = settings.regions.map(function (r) { return r.label.toUpperCase(); }).join(' · ');
    document.querySelectorAll('[data-region]').forEach(function (b) {
      var id = b.getAttribute('data-region');
      if (id !== 'semua') b.textContent = regionLabel(id) + ' hari ini';
    });
    els['weather-place'].textContent = 'Cuaca ' + settings.weather.label;
    els['weather-current'].textContent = 'Koordinat cuaca sekarang: ' + settings.weather.label +
      ' (' + settings.weather.lat + ', ' + settings.weather.lon + ').';
    settings.regions.forEach(function (r, i) {
      els['r' + (i + 1) + '-label'].value = r.label;
      els['r' + (i + 1) + '-ko'].value = r.ko;
    });
    els['weather-lat'].value = settings.weather.lat;
    els['weather-lon'].value = settings.weather.lon;
  }
  function geocode(name) {
    var url = 'https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(name) +
      '&count=5&language=ko&format=json';
    return timeoutFetch(url, 8000).then(function (r) { return r.json(); }).then(function (j) {
      return (j && Array.isArray(j.results)) ? j.results : [];
    });
  }
  function placeName(place) {
    return [place.name, place.admin2, place.admin1].filter(Boolean).join(', ');
  }
  function searchWeatherPlace() {
    var q = cleanText(els['weather-search'].value, 60);
    if (!q) { els['settings-status'].textContent = 'Isi dulu nama tempat yang dicari.'; return; }
    els['settings-status'].textContent = 'Mencari ' + q + ' di Open-Meteo…';
    els['weather-results'].innerHTML = '';
    geocode(q).then(function (results) {
      if (!results.length) {
        els['settings-status'].textContent = 'Tempat tidak ditemukan. Coba nama Korea lain, atau isi koordinat manual di bawah.';
        return;
      }
      els['settings-status'].textContent = 'Pilih tempat yang benar, lalu tekan Simpan.';
      els['weather-results'].innerHTML = results.map(function (place, i) {
        return '<button type="button" class="btn" data-place="' + i + '">' + esc(placeName(place)) +
          ' (' + place.latitude + ', ' + place.longitude + ')</button>';
      }).join('');
      els['weather-results'].querySelectorAll('[data-place]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var place = results[Number(btn.getAttribute('data-place'))];
          settings.weather = { label: place.name, lat: place.latitude, lon: place.longitude };
          applySettingsToUi();
          els['settings-status'].textContent = 'Koordinat cuaca dipilih: ' + placeName(place) + '. Tekan Simpan untuk memakai.';
        });
      });
    }).catch(function () {
      els['settings-status'].textContent = 'Pencarian tempat gagal (jaringan/layanan). Isi koordinat manual di bawah, lalu Simpan.';
    });
  }
  function readSettingsForm() {
    var regions = settings.regions.map(function (r, i) {
      return { id: r.id,
        label: cleanText(els['r' + (i + 1) + '-label'].value) || r.label,
        ko: cleanText(els['r' + (i + 1) + '-ko'].value) || r.ko };
    });
    var lat = Number(els['weather-lat'].value), lon = Number(els['weather-lon'].value);
    var weather = settings.weather;
    if (isFinite(lat) && lat >= -90 && lat <= 90 && isFinite(lon) && lon >= -180 && lon <= 180 &&
        (lat !== weather.lat || lon !== weather.lon)) {
      weather = { label: regions[0].label, lat: lat, lon: lon };
    }
    return sanitizeSettings({ regions: regions, weather: weather });
  }
  function saveSettingsFromForm() {
    var before = settings.regions[0].ko;
    settings = readSettingsForm();
    saveSettings();
    applySettingsToUi();
    /* Berita cache wilayah lama tidak relevan lagi. */
    state.items = []; state.updatedAt = null; state.fromCache = false;
    try { localStorage.removeItem(CACHE_KEY); } catch (e) {}
    var note = 'Pengaturan tersimpan: ' + settings.regions.map(function (r) { return r.label; }).join(', ') + '.';
    if (settings.regions[0].ko !== before) {
      /* Cuaca mengikuti wilayah pertama: cari koordinat nama Korea barunya. */
      geocode(settings.regions[0].ko).then(function (results) {
        if (results.length) {
          settings.weather = { label: results[0].name, lat: results[0].latitude, lon: results[0].longitude };
          saveSettings(); applySettingsToUi();
          els['settings-status'].textContent = note + ' Cuaca mengikuti ' + placeName(results[0]) + '.';
        } else {
          els['settings-status'].textContent = note + ' Koordinat cuaca belum ketemu otomatis, cari manual di panel ini.';
        }
        loadWeather();
      }).catch(function () {
        els['settings-status'].textContent = note + ' Pencarian koordinat cuaca gagal, isi manual bila perlu.';
      });
    } else {
      els['settings-status'].textContent = note;
    }
    refresh();
  }
  function resetSettings() {
    settings = sanitizeSettings(null);
    saveSettings();
    applySettingsToUi();
    state.items = []; state.updatedAt = null; state.fromCache = false;
    try { localStorage.removeItem(CACHE_KEY); } catch (e) {}
    els['settings-status'].textContent = 'Kembali ke bawaan Daeso, Eumseong, Geumwang.';
    refresh();
  }

  document.querySelectorAll('[data-region]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.region = b.getAttribute('data-region');
      document.querySelectorAll('[data-region]').forEach(function (x) { x.classList.toggle('active', x === b); });
      render();
    });
  });
  document.querySelectorAll('[data-cat]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.cat = b.getAttribute('data-cat');
      document.querySelectorAll('[data-cat]').forEach(function (x) { x.classList.toggle('active', x === b); });
      render();
    });
  });
  els.refresh.addEventListener('click', refresh);
  /* Klik kartu atau tombol Baca membuka lembar baca di dalam aplikasi.
     Tautan Berita asli / Google Translate tetap jalan sebagai tautan. */
  els.list.addEventListener('click', function (e) {
    if (e.target.closest('a')) return;
    var card = e.target.closest('[data-idx]');
    if (card) openReader(Number(card.getAttribute('data-idx')));
  });
  els.list.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var card = e.target.closest ? e.target.closest('[data-idx]') : null;
    if (card && e.target === card) { e.preventDefault(); openReader(Number(card.getAttribute('data-idx'))); }
  });
  els['reader-close'].addEventListener('click', closeReader);
  els['reader-backdrop'].addEventListener('click', closeReader);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !els.reader.hidden) closeReader();
  });
  els['weather-search-btn'].addEventListener('click', searchWeatherPlace);
  els['settings-save'].addEventListener('click', saveSettingsFromForm);
  els['settings-reset'].addEventListener('click', resetSettings);
  window.addEventListener('online', render);
  window.addEventListener('offline', render);
  window.addEventListener('resize', drawSky);

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    navigator.serviceWorker.register('./sw.js').catch(function () {});
  }

  window.TemanSaenghwal = { version: APP_VERSION, refresh: refresh, state: state,
    settings: function () { return settings; }, buildFeeds: buildFeeds,
    openReader: openReader, closeReader: closeReader };
  applySettingsToUi();
  tickClock(); setInterval(tickClock, 30000);
  drawSky(); setInterval(drawSky, 300000);
  loadCache(); render();
  refresh();
})();
