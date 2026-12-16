'use strict';
/* Teman Saenghwal v4.3 — 생활, kehidupan sehari-hari.
   Gabungan atas vonis Wahyu: bodi mengikuti Kawan E9 (liquid-glass
   squircle, tab-pill, chip pil, dock bawah kaca), kartu berita carousel
   horizontal ala web Apple (apple-shelf, snap rapi), background ambience
   Sailfish OS gelap yang mengikuti jam dan cuaca. Pulley dan geser
   halaman Sailfish dibuang; tombol/gestur kembali menutup lembar baca
   dan panel lewat history state, bukan keluar aplikasi.
   Berita sekitar wilayah manual (bawaan Daeso/Eumseong/Geumwang) atau
   mengikuti GPS pengguna: reverse geocoding tanpa kunci menentukan kota dan
   negara, edisi serta bahasa berita mengikuti negara itu (Korea, Jepang,
   Indonesia, lainnya menyesuaikan), judul diterjemahkan ke Bahasa Indonesia.
   Sumber: Google News RSS + Naver News (pencarian berita Naver untuk
   wilayah aktif, keselamatan, Visa E-9, PMI di Korea), digabung dan
   didedupe judul mirip, tiap berita ditandai Google atau Naver.
   Terjemahan tanpa kunci, berlapis dan paralel, kartu diperbarui satu
   per satu begitu judulnya jadi: Papago (Naver) dulu -> MyMemory ->
   Google gtx cadangan terakhir, cache lokal, fallback kamus kata
   kunci. Papago tidak mengirim header CORS: di APK diambil native
   oleh MainActivity (/papago), di web POST yang sama lewat
   corsproxy.link (terbukti 200 ACAO * v3.5). LibreTranslate dibuang
   v3.5: semua host publiknya mati/timeout saat diuji dan membuat
   judul macet. Cache terjemahan lama era
   Google tidak dipakai lagi (kunci cache baru).
   Klik kartu membuka lembar baca "Intinya" di dalam aplikasi.
   Kategori nasional Visa E-9 & Orang Asing dan PMI di Korea tidak terikat
   wilayah GPS/manual: feed-nya sendiri, tampil juga di tab Semua.
   Kategori Peringatan Darurat memantau berita peringatan resmi wilayah dan
   menampilkannya menonjol, plus notifikasi browser bila diizinkan saat
   aplikasi terbuka. Ini TIDAK menggantikan Cell Broadcast pemerintah yang
   berbunyi walau HP silent; aplikasi web tidak punya akses ke jalur itu.
   Cuaca dan geocoding: Open-Meteo. Semua tanpa kunci API. */
(function () {
  var APP_VERSION = '4.3';
  /* v3.3, akar bug berita kosong di APK sesudah update: WebView bisa
     memulihkan halaman lama file:///android_asset/index.html dari
     savedInstanceState APK sebelumnya. Asetnya memang baru, tetapi
     origin-nya file:// sehingga deteksi APK gagal, jalur native
     /proxy tidak pernah dicoba, dan semua proksi publik gagal.
     Bridge AndroidBridge hanya ada di APK: bila bridge ada tetapi
     origin bukan appassets, pindah sekali ke origin yang benar. */
  var HAS_BRIDGE = typeof window.AndroidBridge !== 'undefined';
  var IS_APK_ORIGIN = location.hostname === 'appassets.androidplatform.net';
  if (HAS_BRIDGE && !IS_APK_ORIGIN) {
    location.replace('https://appassets.androidplatform.net/assets/index.html');
    return;
  }
  var CACHE_KEY = 'teman-senghwal-cache-v1';
  /* v2: cache terjemahan lama era Google Translate tidak dipakai lagi,
     agar hasil Papago yang tampil (permintaan Wahyu v3.2). */
  var TRANS_KEY = 'teman-senghwal-terjemahan-v2';
  var WEATHER_KEY = 'teman-senghwal-cuaca-v1';
  var SETTINGS_KEY = 'teman-senghwal-pengaturan-v1';
  var ALERT_SEEN_KEY = 'teman-senghwal-peringatan-dilihat-v1';
  var FEED_CACHE_KEY = 'teman-senghwal-feed-cache-v2';
  var OLD_FEED_CACHE_KEY = 'teman-senghwal-feed-cache-v1';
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
    mode: 'manual',
    manualCountryCode: 'KR',
    location: null,
    regions: [
      { id: 'wilayah1', label: 'Daeso', ko: '대소읍' },
      { id: 'wilayah2', label: 'Eumseong', ko: '음성군' },
      { id: 'wilayah3', label: 'Geumwang', ko: '금왕읍' }
    ],
    /* Cuaca manual bukan state bebas: ia terikat ke wilayah pertama.
       forLabel/forKo adalah penanda eksplisit ikatan itu. State lama
       v4.0 tidak punya penanda, jadi label/koordinat yang tidak cocok
       dengan wilayah pertama (kasus lapangan: wilayah Daeso tetapi
       cuaca nyangkut 안산시/Ansan) wajib dibuang saat migrasi. */
    weather: { label: 'Daeso-eup', lat: 36.9678, lon: 127.5428,
               forLabel: 'Daeso', forKo: '대소읍' }
  };
  function cleanText(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 40); }
  function validCoord(lat, lon) {
    return isFinite(lat) && lat >= -90 && lat <= 90 && isFinite(lon) && lon >= -180 && lon <= 180;
  }
  function placeNameKey(v) {
    return cleanText(v, 60).toLowerCase()
      .replace(/[\s_-]+/g, '')
      .replace(/(eup|gun|si|gu|myeon|dong|do)$/, '')
      .replace(/(읍|면|동|구|시|군|리)$/, '');
  }
  function weatherForRegion(region, label, lat, lon) {
    return { label: cleanText(label, 60) || region.label,
             lat: validCoord(lat, lon) ? lat : null,
             lon: validCoord(lat, lon) ? lon : null,
             forLabel: region.label, forKo: region.ko };
  }
  function defaultWeatherForRegion(region) {
    /* Koordinat bawaan hanya diketahui pasti untuk Daeso. Wilayah
       pertama lain yang koordinatnya belum ketemu ditandai pending
       (lat/lon null) dan dicarikan lewat geocoding saat cuaca dimuat,
       bukan diisi koordinat kota lain yang basi. */
    if (placeNameKey(region.label) === 'daeso' || placeNameKey(region.ko) === '대소') {
      return weatherForRegion(region, 'Daeso-eup', 36.9678, 127.5428);
    }
    return weatherForRegion(region, region.label, null, null);
  }
  function weatherMatchesRegion(weather, region) {
    if (!weather || !region) return false;
    if (weather.forLabel || weather.forKo) {
      return cleanText(weather.forLabel, 60) === region.label &&
             cleanText(weather.forKo, 60) === region.ko;
    }
    /* State lama tanpa penanda hanya dipercaya bila labelnya memang
       wilayah pertama itu sendiri (Daeso-eup cocok Daeso/대소읍,
       안산시 tidak cocok Daeso). */
    var key = placeNameKey(weather.label);
    return !!key && (key === placeNameKey(region.label) ||
                     key === placeNameKey(region.ko));
  }
  function sanitizeLocation(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var lat = Number(raw.lat), lon = Number(raw.lon);
    var cc = cleanText(raw.countryCode, 2).toUpperCase();
    if (!validCoord(lat, lon) || !/^[A-Z]{2}$/.test(cc)) return null;
    var label = cleanText(raw.label, 60), localName = cleanText(raw.localName, 60);
    if (!label || !localName) return null;
    return {
      label: label, localName: localName,
      parentLabel: cleanText(raw.parentLabel, 60) || label,
      parentLocal: cleanText(raw.parentLocal, 60) || localName,
      areaLabel: cleanText(raw.areaLabel, 60) || cleanText(raw.countryName, 60) || cc,
      areaLocal: cleanText(raw.areaLocal, 60) || cleanText(raw.countryName, 60) || localName,
      countryCode: cc, countryName: cleanText(raw.countryName, 60) || cc,
      lat: lat, lon: lon, at: cleanText(raw.at, 40) || null
    };
  }
  function sanitizeSettings(raw) {
    var out = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    if (!raw || typeof raw !== 'object') return out;
    if (Array.isArray(raw.regions)) {
      raw.regions.slice(0, 3).forEach(function (r, i) {
        if (!r) return;
        var label = cleanText(r.label), ko = cleanText(r.ko || r.local);
        if (label) out.regions[i].label = label;
        if (ko) out.regions[i].ko = ko;
        if (r.broad) out.regions[i].broad = true; else delete out.regions[i].broad;
      });
    }
    /* Migrasi v4.1: cuaca manual lama yang tidak terikat wilayah
       pertama dibuang, diganti cuaca wilayah pertama itu sendiri. */
    out.weather = defaultWeatherForRegion(out.regions[0]);
    if (raw.weather && weatherMatchesRegion(raw.weather, out.regions[0])) {
      var lat = raw.weather.lat == null ? null : Number(raw.weather.lat);
      var lon = raw.weather.lon == null ? null : Number(raw.weather.lon);
      out.weather = weatherForRegion(out.regions[0],
        cleanText(raw.weather.label, 60) || out.regions[0].label, lat, lon);
    }
    out.manualCountryCode = /^[A-Z]{2}$/.test(cleanText(raw.manualCountryCode, 2).toUpperCase())
      ? cleanText(raw.manualCountryCode, 2).toUpperCase() : 'KR';
    out.location = sanitizeLocation(raw.location);
    out.mode = (raw.mode === 'lokasi' && out.location) ? 'lokasi' : 'manual';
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
  /* ---------- Profil negara: edisi berita, bahasa sumber, kata kunci ----------
     Universal mengikuti kita sedang di mana: negara dari GPS reverse
     geocoding atau wilayah manual hasil pencarian tempat. Korea,
     Jepang, Indonesia profil penuh; negara lain memakai edisi Google
     News dan bahasa setempat sejauh dikenal, lalu diterjemahkan ke
     Bahasa Indonesia (Indonesia sendiri tidak diterjemahkan). */
  var PROFILES = {
    KR: { lang: 'ko', langLabel: 'Bahasa Korea', hl: 'ko', gl: 'KR', ceid: 'KR:ko',
      tz: 'Asia/Seoul', tzLabel: 'KST', countryLabel: 'Korea Selatan',
      safety: '(화재 OR 소방 OR 사고)',
      weather: '(날씨 OR 기상특보 OR 한파 OR 대설 OR 호우 OR 강풍 OR 미세먼지 OR 주의보 OR 경보 OR 기온 OR 안개 OR 빙판)',
      civil: '(행사 OR 축제 OR 군청 OR 시청 OR 도로 OR 버스 OR 날씨)',
      alert: '(재난문자 OR 긴급재난 OR 호우경보 OR 대설 OR 지진 OR 실종 OR 앰버 OR 산불)',
      alertTerms: ['재난문자', '긴급재난', '호우경보', '대설', '지진', '실종', '앰버', '산불', '긴급'] },
    JP: { lang: 'ja', langLabel: 'Bahasa Jepang', hl: 'ja', gl: 'JP', ceid: 'JP:ja',
      tz: 'Asia/Tokyo', tzLabel: 'JST', countryLabel: 'Jepang',
      safety: '(火災 OR 消防 OR 事故)',
      weather: '(天気 OR 気象 OR 寒波 OR 大雪 OR 大雨 OR 強風 OR 警報 OR 注意報 OR 気温 OR 霧)',
      civil: '(イベント OR 祭り OR 市役所 OR 区役所 OR 道路 OR バス OR 天気)',
      alert: '(緊急速報 OR 警報 OR 地震 OR 津波 OR 行方不明 OR 大雨 OR 洪水 OR 台風)',
      alertTerms: ['緊急速報', '警報', '地震', '津波', '行方不明', '大雨', '洪水', '台風', '緊急'] },
    ID: { lang: 'id', langLabel: 'Bahasa Indonesia', hl: 'id', gl: 'ID', ceid: 'ID:id',
      tz: 'Asia/Jakarta', tzLabel: 'WIB', countryLabel: 'Indonesia',
      safety: '(kebakaran OR kecelakaan OR pemadam)',
      weather: '(cuaca OR "peringatan dini" OR "hujan lebat" OR "angin kencang" OR banjir)',
      civil: '(acara OR festival OR pemda OR jalan OR bus OR cuaca)',
      alert: '(peringatan dini OR gempa OR banjir OR tsunami OR orang hilang OR evakuasi)',
      alertTerms: ['peringatan dini', 'gempa', 'banjir', 'tsunami', 'orang hilang', 'evakuasi', 'amber'] }
  };
  var LANG_BY_COUNTRY = { CN: 'zh-CN', TW: 'zh-TW', HK: 'zh-TW', TH: 'th', VN: 'vi', MY: 'ms',
    BN: 'ms', SG: 'en', PH: 'en', AU: 'en', NZ: 'en', GB: 'en-GB', US: 'en', CA: 'en',
    DE: 'de', FR: 'fr', ES: 'es', IT: 'it', NL: 'nl', BE: 'nl', RU: 'ru', IN: 'en',
    AE: 'ar', SA: 'ar', QA: 'ar', KW: 'ar', TR: 'tr', BR: 'pt', PT: 'pt', PL: 'pl',
    SE: 'sv', NO: 'no', DK: 'da', FI: 'fi', CZ: 'cs', HU: 'hu', RO: 'ro', GR: 'el',
    UA: 'uk', MX: 'es', AR: 'es', CL: 'es', CO: 'es', PE: 'es', ZA: 'en', NG: 'en',
    KE: 'en', EG: 'ar', PK: 'en', BD: 'bn', LK: 'en', NP: 'ne', KH: 'km', MM: 'my',
    LA: 'lo' };
  var TZ_BY_COUNTRY = { TH: 'Asia/Bangkok', VN: 'Asia/Ho_Chi_Minh',
    MY: 'Asia/Kuala_Lumpur', SG: 'Asia/Singapore', PH: 'Asia/Manila',
    CN: 'Asia/Shanghai', TW: 'Asia/Taipei', HK: 'Asia/Hong_Kong',
    AU: 'Australia/Sydney', NZ: 'Pacific/Auckland', GB: 'Europe/London',
    DE: 'Europe/Berlin', FR: 'Europe/Paris', ES: 'Europe/Madrid',
    IT: 'Europe/Rome', NL: 'Europe/Amsterdam', RU: 'Europe/Moscow',
    TR: 'Europe/Istanbul', AE: 'Asia/Dubai', SA: 'Asia/Riyadh',
    IN: 'Asia/Kolkata', US: 'America/New_York', CA: 'America/Toronto' };
  var LANG_LABEL = { ko: 'Bahasa Korea', ja: 'Bahasa Jepang', id: 'Bahasa Indonesia',
    th: 'Bahasa Thai', vi: 'Bahasa Vietnam', ms: 'Bahasa Melayu',
    'zh-CN': 'Bahasa Mandarin sederhana', 'zh-TW': 'Bahasa Mandarin tradisional',
    en: 'Bahasa Inggris', 'en-GB': 'Bahasa Inggris', de: 'Bahasa Jerman',
    fr: 'Bahasa Prancis', es: 'Bahasa Spanyol', it: 'Bahasa Italia',
    nl: 'Bahasa Belanda', ru: 'Bahasa Rusia', ar: 'Bahasa Arab',
    tr: 'Bahasa Turki', pt: 'Bahasa Portugis' };
  var LOCAL_TERMS = {
    th: { safety: '(ไฟไหม้ OR อุบัติเหตุ OR กู้ภัย)',
      weather: '(อากาศ OR พยากรณ์อากาศ OR ฝนตกหนัก OR น้ำท่วม OR พายุ)',
      civil: '(เทศกาล OR กิจกรรม OR ถนน OR รถเมล์ OR อากาศ)',
      alert: '(เตือนภัย OR แผ่นดินไหว OR น้ำท่วม OR คนหาย OR อพยพ)',
      alertTerms: ['เตือนภัย', 'แผ่นดินไหว', 'น้ำท่วม', 'คนหาย', 'อพยพ'] },
    vi: { safety: '(cháy OR tai nạn OR cứu hỏa)',
      weather: '(thời tiết OR mưa lớn OR bão OR ngập lụt OR cảnh báo)',
      civil: '(lễ hội OR sự kiện OR đường OR xe buýt OR thời tiết)',
      alert: '(cảnh báo khẩn cấp OR động đất OR lũ lụt OR mất tích OR sơ tán)',
      alertTerms: ['cảnh báo khẩn cấp', 'động đất', 'lũ lụt', 'mất tích', 'sơ tán'] },
    ms: { safety: '(kebakaran OR kemalangan OR bomba)',
      weather: '(cuaca OR hujan lebat OR banjir OR ribut OR amaran)',
      civil: '(festival OR acara OR jalan OR bas OR cuaca)',
      alert: '(amaran kecemasan OR gempa bumi OR banjir OR orang hilang OR pemindahan)',
      alertTerms: ['amaran kecemasan', 'gempa bumi', 'banjir', 'orang hilang'] },
    'zh-CN': { safety: '(火灾 OR 消防 OR 事故)',
      weather: '(天气 OR 气象 OR 暴雨 OR 台风 OR 寒潮 OR 警报)',
      civil: '(活动 OR 节日 OR 市政府 OR 道路 OR 公交 OR 天气)',
      alert: '(紧急警报 OR 地震 OR 洪水 OR 台风 OR 失踪 OR 疏散)',
      alertTerms: ['紧急警报', '地震', '洪水', '台风', '失踪', '疏散'] },
    'zh-TW': { safety: '(火災 OR 消防 OR 事故)',
      weather: '(天氣 OR 氣象 OR 暴雨 OR 颱風 OR 寒流 OR 警報)',
      civil: '(活動 OR 節日 OR 市政府 OR 道路 OR 公車 OR 天氣)',
      alert: '(緊急警報 OR 地震 OR 洪水 OR 颱風 OR 失蹤 OR 疏散)',
      alertTerms: ['緊急警報', '地震', '洪水', '颱風', '失蹤', '疏散'] }
  };
  function deviceTz() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul'; }
    catch (e) { return 'Asia/Seoul'; }
  }
  function profileFor(cc) {
    cc = cleanText(cc, 2).toUpperCase() || 'KR';
    if (PROFILES[cc]) return PROFILES[cc];
    var lang = LANG_BY_COUNTRY[cc] || 'en';
    var terms = LOCAL_TERMS[lang] || {
      safety: '(fire OR accident OR emergency)',
      weather: '(weather OR "weather warning" OR storm OR "heavy rain" OR snow OR fog)',
      civil: '(event OR festival OR city hall OR road OR bus OR weather)',
      alert: '(emergency alert OR amber alert OR earthquake OR tsunami OR missing OR evacuation OR flood warning)',
      alertTerms: ['emergency alert', 'amber alert', 'earthquake', 'tsunami', 'missing', 'evacuation', 'flood warning']
    };
    return { lang: lang, langLabel: LANG_LABEL[lang] || ('bahasa setempat (' + lang + ')'),
      hl: cc === 'HK' ? 'zh-HK' : lang, gl: cc,
      ceid: cc === 'HK' ? 'HK:zh-Hant' : cc + ':' + lang,
      tz: TZ_BY_COUNTRY[cc] || deviceTz(), tzLabel: '', countryLabel: cc,
      safety: terms.safety, weather: terms.weather, civil: terms.civil,
      alert: terms.alert, alertTerms: terms.alertTerms };
  }
  function isLocationMode() { return settings.mode === 'lokasi' && !!settings.location; }
  function activeCountryCode() {
    return isLocationMode() ? settings.location.countryCode
      : (settings.manualCountryCode || 'KR');
  }
  function activeProfile() { return profileFor(activeCountryCode()); }
  /* Kategori nasional Visa E-9/PMI hanya relevan di Korea atau mode
     manual Korea. Di Jepang/negara lain jangan memaksa berita Korea. */
  function koreaNationalRelevant() { return activeCountryCode() === 'KR'; }
  /* Tiga wilayah aktif: manual dari pengaturan, lokasi dari hasil GPS.
     Bentuk sama {id,label,local} agar tab, deteksi, dan kueri satu jalur. */
  function activeRegions() {
    if (isLocationMode()) {
      var L = settings.location;
      return [
        { id: 'wilayah1', label: L.label, local: L.localName },
        { id: 'wilayah2', label: L.parentLabel, local: L.parentLocal },
        /* Wilayah 3 mode lokasi adalah daerah yang lebih luas (provinsi/
           prefektur/negara), kuerinya berdiri sendiri, bukan induk+luas. */
        { id: 'wilayah3', label: L.areaLabel, local: L.areaLocal, broad: true }
      ];
    }
    return settings.regions.map(function (r) { return { id: r.id, label: r.label, local: r.ko, broad: !!r.broad }; });
  }
  /* Tanda tangan wilayah aktif: satu-satunya kunci sah untuk cache
     berita lokal. Manual Ansan, manual Daeso, dan GPS Tokyo harus
     punya tanda tangan berbeda; cache lama tidak boleh dipakai lintas
     tanda tangan, walau negaranya sama. */
  function activeRegionSignature() {
    var regions = activeRegions(), p = activeProfile();
    if (isLocationMode()) {
      var L = settings.location;
      return 'lokasi|' + L.countryCode + '|' + p.hl + '-' + p.gl + '|' +
        regions.map(function (r) { return r.local; }).join('|') + '|' +
        L.lat.toFixed(2) + ',' + L.lon.toFixed(2);
    }
    return 'manual|' + (settings.manualCountryCode || 'KR') + '|' + p.hl + '-' + p.gl + '|' +
      regions.map(function (r) { return r.local; }).join('|');
  }
  function activeRegionDescription() {
    var regions = activeRegions(), p = activeProfile();
    var names = regions.map(function (r) { return r.label; })
      .filter(function (v, i, a) { return v && a.indexOf(v) === i; }).join(' · ');
    var locals = regions.map(function (r) { return r.local; })
      .filter(function (v, i, a) { return v && a.indexOf(v) === i; }).join(' · ');
    return (isLocationMode() ? 'GPS ' + settings.location.countryName : 'Manual') +
      ' · ' + names + (locals && locals !== names ? ' (' + locals + ')' : '') +
      ' · edisi ' + p.hl + '-' + p.gl;
  }
  function regionById(id) {
    var regions = activeRegions();
    for (var i = 0; i < regions.length; i++) if (regions[i].id === id) return regions[i];
    return regions[1];
  }
  function regionLabel(id) { return regionById(id).label; }
  /* Label wilayah pil pendek (v3.9): Geumwang-eup -> Geumwang,
     Eumseong-gun -> Eumseong, Chungcheongbuk-do -> Chungbuk.
     Nama lengkap tetap di aria-label/title; label terlihat satu
     baris dan tidak patah di tengah kata. */
  function regionShortLabel(label) {
    var s = cleanText(label, 60);
    var known = {
      'Chungcheongbuk-do': 'Chungbuk', 'Chungcheongnam-do': 'Chungnam',
      'Gyeongsangbuk-do': 'Gyeongbuk', 'Gyeongsangnam-do': 'Gyeongnam',
      'Jeollabuk-do': 'Jeonbuk', 'Jeollanam-do': 'Jeonnam',
      'Gangwon-do': 'Gangwon', 'Gyeonggi-do': 'Gyeonggi', 'Jeju-do': 'Jeju',
      'Chungcheongbuk': 'Chungbuk', 'Chungcheongnam': 'Chungnam'
    };
    if (known[s]) return known[s];
    s = s.replace(/\s+(City|District|County|Province|Prefecture)$/i, '');
    s = s.replace(/-(eup|gun|do|si|gu|myeon|dong)$/i, '');
    s = s.split(/\s+/)[0] || s;
    return s;
  }
  /* Berita nasional (visa/PMI) berlabel wilayahnya sendiri, bukan wilayah
     GPS/manual yang sedang aktif. */
  function itemRegionLabel(it) {
    return it.regionLabel || (it.region === 'nasional' ? 'Korea · nasional' : regionLabel(it.region));
  }
  /* Inti nama lokal untuk deteksi di judul: 대소읍 -> 대소, 음성군 -> 음성,
     千代田区 -> 千代田, 東京都 -> 東京, Ansan-si -> Ansan. */
  function coreLocal(local) {
    var token = cleanText(local, 60).split(/\s+/).pop() || '';
    var core = token
      .replace(/(읍|면|동|구|시|군|리)$/, '')
      .replace(/(都|道|府|県|市|区|町|村)$/, '')
      .replace(/-(si|gu|do|gun|eup|myeon|dong)$/i, '')
      .replace(/\s+(City|District|County|Province|Prefecture)$/i, '');
    return core.length >= 2 ? core : token;
  }
  function regionQuery(region, regions) {
    var parent = (regions || activeRegions())[1];
    if (region.id === parent.id || region.broad) return region.local;
    if (region.local.indexOf(coreLocal(parent.local)) >= 0) return region.local;
    if (parent.local.indexOf(coreLocal(region.local)) >= 0) return region.local;
    return parent.local + ' ' + region.local;
  }
  /* Kueri Google memakai when:7d dan grup OR; pencarian berita Naver
     memakai operator | dan tanpa when:. Turunkan kueri Naver dari
     kueri Google yang sama agar wilayah/kategori tidak menyimpang. */
  function naverQuery(googleQuery) {
    return String(googleQuery || '')
      .replace(/\s*when:\d+d\b/g, '')
      .replace(/\bOR\b/g, '|')
      .replace(/\s+/g, ' ').trim();
  }
  function naverVariant(feed, priority) {
    var out = {};
    Object.keys(feed).forEach(function (k) { out[k] = feed[k]; });
    out.id = feed.id + '-naver';
    out.provider = 'naver';
    out.priority = priority;
    out.label = feed.label + ' (Naver)';
    out.query = naverQuery(feed.query);
    return out;
  }
  function buildFeeds() {
    var regions = activeRegions(), p = activeProfile();
    var signature = activeRegionSignature();
    var r1 = regions[0], r2 = regions[1], r3 = regions[2];
    var googleFeeds = [
      { id: 'darurat', region: 'wilayah2', label: 'Peringatan darurat ' + r2.label, alertFeed: true,
        cat: 'darurat', priority: 0, query: r2.local + ' ' + p.alert + ' when:3d' },
      { id: 'wilayah1', region: 'wilayah1', label: r1.label, priority: 1,
        query: regionQuery(r1, regions) + ' when:7d' },
      { id: 'wilayah2', region: 'wilayah2', label: r2.label, priority: 2,
        query: regionQuery(r2, regions) + ' when:3d' },
      { id: 'keselamatan', region: 'wilayah2', label: 'Keselamatan ' + r2.label, priority: 3,
        query: r2.local + ' ' + p.safety + ' when:7d' },
      /* Feed cuaca khusus berlabel kategori eksplisit. Dulu tidak ada:
         berita cuaca hanya menumpang feed sipil (날씨 satu dari tujuh
         kata OR) lalu kalah prioritas dari darurat/keselamatan dan
         terpotong batas 100 kartu, sehingga chip Cuaca & peringatan
         tampil 0 padahal 100 berita terambil (screenshot v3.7).
         Wilayah induk + wilayah luas: berita cuaca Korea sering
         terbit per provinsi (mis. [날씨] 충청북도 …). */
      { id: 'cuaca', region: 'wilayah2', label: 'Cuaca & peringatan ' + r2.label,
        cat: 'cuaca', priority: 3.6,
        query: '(' + r2.local + (r3.local && r3.local !== r2.local ? ' OR ' + r3.local : '') +
          ') ' + p.weather + ' when:7d' },
      { id: 'wilayah3', region: 'wilayah3', label: r3.label, priority: 7,
        query: regionQuery(r3, regions) + ' when:7d' },
      { id: 'sipil-acara', region: 'wilayah2', label: 'Acara & sipil ' + r2.label, priority: 8,
        query: r2.local + ' ' + p.civil + ' when:7d' }
    ];
    /* Naver News hanya untuk profil Korea: wilayah aktif + keselamatan.
       Di Jepang/negara lain berita wilayah tetap dari Google edisi
       setempat; kategori nasional Korea tetap dapat Naver di bawah. */
    var naverFeeds = [];
    if (p.lang === 'ko') {
      naverFeeds = [
        naverVariant(googleFeeds[1], 1.5), /* wilayah1 */
        naverVariant(googleFeeds[2], 2.5), /* wilayah2 */
        naverVariant(googleFeeds[3], 3.5), /* keselamatan */
        naverVariant(googleFeeds[4], 3.7), /* cuaca */
        naverVariant(googleFeeds[5], 7.5)  /* wilayah3 */
      ];
    }
    /* Konteks wilayah dibekukan ke tiap feed saat dibangun. Hasil
       fetch lama yang selesai sesudah ganti wilayah tidak boleh
       dilabeli ulang memakai wilayah/profil aktif yang baru. */
    googleFeeds.concat(naverFeeds).forEach(function (feed) {
      feed.signature = signature;
      feed.profile = p;
      feed.regions = regions;
      feed.lang = p.lang;
      feed.edition = { hl: p.hl, gl: p.gl, ceid: p.ceid };
    });
    var national = !koreaNationalRelevant() ? [] : NATIONAL_FEEDS.map(function (feed) {
      var copy = {};
      Object.keys(feed).forEach(function (k) { copy[k] = feed[k]; });
      copy.signature = 'nasional';
      copy.profile = profileFor(copy.edition && copy.edition.gl === 'ID' ? 'ID' : 'KR');
      copy.regions = regions;
      return copy;
    });
    return googleFeeds.concat(naverFeeds, national);
  }
  /* Feed nasional untuk pekerja migran: tidak terikat wilayah GPS/manual,
     edisi dan bahasa sumbernya tetap walau pengguna sedang di Jepang.
     Visa E-9/E-7 dan pekerja asing resmi di Korea (terutama manufaktur,
     juga kunjungan kerja umum), jendela 14 hari karena berita kebijakan
     tidak terbit tiap hari. PMI di Korea dari dua arah: media Korea
     berbahasa Korea (diterjemahkan) dan media Indonesia edisi Indonesia
     (judulnya sudah Bahasa Indonesia, tidak diterjemahkan). */
  var EDITION_KR = { hl: 'ko', gl: 'KR', ceid: 'KR:ko' };
  var EDITION_ID = { hl: 'id', gl: 'ID', ceid: 'ID:id' };
  var NATIONAL_FEEDS = [
    { id: 'visa', region: 'nasional', regionLabel: 'Korea · nasional', national: true,
      cat: 'visa', lang: 'ko', edition: EDITION_KR, priority: 4,
      label: 'Visa E-9 & Orang Asing',
      query: '(고용허가제 OR "E-9 비자" OR "E-7 비자" OR "외국인 근로자" OR 외국인력 OR 방문취업 OR "외국인 근로자 제조업") when:14d' },
    { id: 'pmi-ko', region: 'nasional', regionLabel: 'Korea · nasional', national: true,
      cat: 'pmi', lang: 'ko', edition: EDITION_KR, priority: 6,
      label: 'PMI di Korea (media Korea)',
      query: '("인도네시아 근로자" OR "인도네시아 이주노동자" OR "인도네시아 노동자" OR "인니 노동자" OR "주한 인니" OR "인도네시아인 근로자") when:14d' },
    { id: 'visa-naver', region: 'nasional', regionLabel: 'Korea · nasional', national: true,
      cat: 'visa', lang: 'ko', provider: 'naver', priority: 4.5,
      label: 'Visa E-9 & Orang Asing (Naver)',
      query: '(고용허가제 | "E-9 비자" | "E-7 비자" | "외국인 근로자" | 외국인력 | 방문취업)' },
    { id: 'pmi-ko-naver', region: 'nasional', regionLabel: 'Korea · nasional', national: true,
      cat: 'pmi', lang: 'ko', provider: 'naver', priority: 6.5,
      label: 'PMI di Korea media Korea (Naver)',
      query: '("인도네시아 근로자" | "인도네시아 이주노동자" | "인도네시아 노동자" | "인니 노동자" | "주한 인니" | "인도네시아인 근로자")' },
    { id: 'pmi-id', region: 'nasional', regionLabel: 'Indonesia–Korea', national: true,
      cat: 'pmi', lang: 'id', edition: EDITION_ID, priority: 5,
      label: 'PMI di Korea (media Indonesia)',
      query: '("pekerja migran Indonesia" OR "buruh migran Indonesia" OR "pekerja Indonesia" OR PMI) ("Korea Selatan" OR Korsel) when:14d' }
  ];
  var FEEDS = buildFeeds();
  var CAT_LABEL = {
    darurat: 'Peringatan darurat',
    keselamatan: 'Kebakaran & keselamatan', lokal: 'Berita lokal', cuaca: 'Cuaca & peringatan',
    acara: 'Acara', jalan: 'Jalan & transit', sipil: 'Sipil',
    visa: 'Visa E-9 & Orang Asing', pmi: 'PMI di Korea'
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
    ['날씨', 'cuaca', 'cuaca'], ['기상', 'cuaca', 'cuaca'], ['한파', 'gelombang dingin', 'cuaca'],
    ['폭설', 'salju lebat', 'cuaca'], ['대설', 'salju lebat', 'cuaca'], ['눈', 'salju', 'cuaca'],
    ['비 예보', 'hujan', 'cuaca'], ['비 소식', 'hujan', 'cuaca'], /* bukan '비' saja: 비자 = visa */
    ['호우', 'hujan lebat', 'cuaca'], ['폭우', 'hujan lebat', 'cuaca'],
    ['강풍', 'angin kencang', 'cuaca'], ['태풍', 'topan', 'cuaca'],
    ['기온', 'suhu udara', 'cuaca'], ['영하', 'di bawah nol', 'cuaca'],
    ['추위', 'cuaca dingin', 'cuaca'], ['폭염', 'gelombang panas', 'cuaca'],
    ['주의보', 'peringatan cuaca', 'cuaca'], ['특보', 'peringatan cuaca', 'cuaca'],
    ['경보', 'peringatan serius', 'cuaca'], ['미세먼지', 'debu halus', 'cuaca'],
    ['황사', 'debu kuning', 'cuaca'], ['안개', 'kabut', 'cuaca'],
    ['빙판', 'jalan licin es', 'cuaca'], ['살얼음', 'es tipis', 'cuaca'],
    ['결빙', 'pembekuan', 'cuaca'], ['적설', 'tumpukan salju', 'cuaca'],
    ['강수', 'curah hujan', 'cuaca'], ['일교차', 'selisih suhu harian', 'cuaca'],
    ['체감온도', 'suhu terasa', 'cuaca'], ['건조', 'kering', 'cuaca'],
    ['침수', 'genangan/banjir', 'cuaca'],
    ['행사', 'acara', 'acara'], ['축제', 'festival', 'acara'], ['공연', 'pertunjukan', 'acara'],
    ['전시', 'pameran', 'acara'], ['개최', 'diselenggarakan', 'acara'],
    ['도로', 'jalan', 'jalan'], ['버스', 'bus', 'jalan'], ['교통', 'lalu lintas', 'jalan'],
    ['공사', 'pekerjaan konstruksi', 'jalan'], ['통제', 'pembatasan/pengaturan', 'jalan'],
    ['군청', 'kantor kabupaten', 'sipil'], ['군수', 'bupati', 'sipil'],
    ['주민', 'warga', 'sipil'], ['지원', 'bantuan/dukungan', 'sipil'],
    ['예산', 'anggaran', 'sipil'], ['사업', 'proyek/program', 'sipil'],
    ['개장', 'pembukaan', 'lokal'], ['오픈', 'pembukaan', 'lokal'],
    ['주택', 'rumah', 'lokal'], ['아파트', 'apartemen', 'lokal'],
    ['시장', 'pasar', 'lokal'], ['학교', 'sekolah', 'lokal'], ['병원', 'rumah sakit', 'lokal'],
    /* Istilah pekerja asing / PMI untuk kategori nasional. */
    ['인도네시아 이주노동자', 'pekerja migran Indonesia', 'pmi'],
    ['인도네시아 근로자', 'pekerja Indonesia', 'pmi'],
    ['인도네시아 노동자', 'pekerja Indonesia', 'pmi'],
    ['인니 노동자', 'pekerja Indonesia', 'pmi'],
    ['주한 인니', 'warga Indonesia di Korea', 'pmi'],
    ['pekerja migran Indonesia', 'pekerja migran Indonesia', 'pmi'],
    ['PMI Korea', 'PMI di Korea', 'pmi'],
    ['고용허가제', 'sistem izin kerja (EPS)', 'visa'],
    ['외국인 근로자', 'pekerja asing', 'visa'], ['외국인력', 'tenaga kerja asing', 'visa'],
    ['방문취업', 'visa kunjungan kerja (H-2)', 'visa'],
    ['이주노동자', 'pekerja migran', 'visa'],
    ['E-9', 'visa E-9', 'visa'], ['E-7', 'visa E-7', 'visa'],
    ['제조업', 'manufaktur', 'lokal'],
    /* Istilah Jepang untuk mode lokasi di Jepang. */
    ['火災', 'kebakaran', 'keselamatan'], ['消防', 'pemadam kebakaran', 'keselamatan'],
    ['事故', 'kecelakaan', 'keselamatan'], ['死亡', 'meninggal dunia', 'keselamatan'],
    ['けが', 'luka-luka', 'keselamatan'], ['避難', 'evakuasi', 'keselamatan'],
    ['警察', 'polisi', 'keselamatan'], ['工場', 'pabrik', 'lokal'],
    ['天気', 'cuaca', 'cuaca'], ['寒波', 'gelombang dingin', 'cuaca'],
    ['大雪', 'salju lebat', 'cuaca'], ['雪', 'salju', 'cuaca'], ['雨', 'hujan', 'cuaca'],
    ['気温', 'suhu udara', 'cuaca'], ['注意報', 'peringatan cuaca', 'cuaca'],
    ['イベント', 'acara', 'acara'], ['祭り', 'festival', 'acara'], ['開催', 'diselenggarakan', 'acara'],
    ['道路', 'jalan', 'jalan'], ['バス', 'bus', 'jalan'], ['交通', 'lalu lintas', 'jalan'],
    ['工事', 'pekerjaan konstruksi', 'jalan'], ['規制', 'pembatasan/pengaturan', 'jalan'],
    ['市役所', 'balai kota', 'sipil'], ['区役所', 'kantor distrik', 'sipil'],
    ['住民', 'warga', 'sipil'], ['支援', 'bantuan/dukungan', 'sipil'],
    ['住宅', 'rumah', 'lokal'], ['市場', 'pasar', 'lokal'], ['学校', 'sekolah', 'lokal'],
    ['病院', 'rumah sakit', 'lokal'], ['電車', 'kereta', 'jalan'], ['駅', 'stasiun', 'jalan']
  ];
  var CAT_PRIORITY = ['darurat', 'keselamatan', 'pmi', 'visa', 'cuaca', 'jalan', 'acara', 'sipil', 'lokal'];

  var state = { items: [], region: 'semua', cat: 'semua', updatedAt: null, fromCache: false,
    feedLog: [], staleFeeds: 0, cachedFeeds: 0,
    /* Percobaan terakhir dicatat saat pengambilan dimulai, bukan hanya
       saat berhasil: status tidak lagi "belum pernah" padahal aplikasi
       sedang/baru mencoba (screenshot lapangan v3.0). */
    lastAttemptAt: null, attempting: false, lastAttemptFailed: false,
    newsSignature: null, activeRegion: '' };
  /* Generasi pengambilan berita: ganti wilayah/mode menaikkan nomor
     ini, hasil fetch generasi lama dibuang seluruhnya. */
  var newsSeq = 0;
  var els = {};
  ['list', 'status', 'refresh', 'clock', 'today', 'net-badge', 'w-temp', 'w-desc', 'w-detail', 'source-status',
   'eyebrow', 'hero-sub', 'active-region-status', 'locate-btn', 'manual-btn', 'notify-btn', 'location-status', 'alert-zone',
   'diag-status', 'version-pill',
   'weather-place', 'weather-current', 'weather-search', 'weather-search-btn', 'weather-results',
   'weather-lat', 'weather-lon', 'settings-save', 'settings-reset', 'settings-status',
   'r1-label', 'r1-ko', 'r2-label', 'r2-ko', 'r3-label', 'r3-ko',
   'reader', 'reader-backdrop', 'reader-close', 'reader-tags', 'reader-title', 'reader-original',
   'reader-meta', 'reader-inti', 'reader-article', 'reader-article-status',
   'reader-article-heading',
   'reader-desc-wrap', 'reader-desc', 'reader-desc-original',
   'reader-desc-status', 'reader-source', 'reader-papago', 'reader-papago-web', 'app-version',
   'settings-open-btn', 'settings-panel', 'shell', 'place-title',
   'shelf-counter', 'shelf-prev', 'shelf-next', 'compact-list', 'compact-count',
   'dock-refresh', 'dock-locate', 'dock-settings', 'home-btn', 'back-top-btn']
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
  /* Alasan gagal ringkas tanpa HTML mentah: halaman blokir proksi
     menjawab <html lang="ko">...<meta ...> dan itu dulu tampil utuh
     di kotak diagnosis (screenshot v3.7). Buang tag, rapikan spasi,
     potong pendek. */
  function shortErrorText(s, max) {
    var t = String(s || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&[a-z#0-9]+;/gi, ' ')
      .replace(/\s+/g, ' ').trim();
    var limit = max || 56;
    return t.length > limit ? t.slice(0, limit) + '…' : t;
  }
  function timeoutFetch(url, ms, options) {
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, ms || 9000) : null;
    var opts = options || {};
    if (ctl) opts.signal = ctl.signal;
    return fetch(url, opts).then(function (r) {
      if (t) clearTimeout(t);
      if (!r.ok) {
        /* Badan respons 502 native membawa alasan gagalnya; tampilkan
           ringkas agar diagnosis terbaca, bukan hanya kode HTTP. */
        return r.text().then(function (body) {
          var reason = shortErrorText(body, 80);
          throw new Error('HTTP ' + r.status + (reason ? ' ' + reason : ''));
        }, function () { throw new Error('HTTP ' + r.status); });
      }
      return r;
    }, function (e) { if (t) clearTimeout(t); throw e; });
  }
  function naverUrl(feed) {
    /* Pencarian berita Naver versi mobile, urut terbaru. Halaman ini
       terbukti bisa diambil dan diurai (judul .title, ringkasan .body,
       sumber .prof, waktu relatif Korea) tanpa kunci; OpenAPI Naver
       resmi butuh client ID/secret sehingga tidak dipakai. */
    return 'https://m.search.naver.com/search.naver?where=m_news&query=' +
      encodeURIComponent(feed.query) + '&sort=1&ssc=tab.m_news.all';
  }
  function feedUrl(query, feed) {
    /* Feed nasional memakai edisinya sendiri (Korea/Indonesia) walau
       wilayah aktif sedang di negara lain. */
    var p = (feed && feed.edition) || activeProfile();
    return 'https://news.google.com/rss/search?q=' + encodeURIComponent(query) +
      '&hl=' + encodeURIComponent(p.hl) + '&gl=' + encodeURIComponent(p.gl) +
      '&ceid=' + encodeURIComponent(p.ceid);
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
  /* Urai hasil pencarian berita Naver (HTML). Struktur per berita:
     tautan judul data-heatmap-target=".title", ringkasan ".body" dengan
     href sama, sumber di ".prof", waktu relatif (분 전/시간 전/일 전)
     atau tanggal YYYY.MM.DD. Diubah jadi bentuk normalize yang sama
     dengan RSS Google, provider ditandai 'naver'. */
  function naverRelativeDate(text) {
    var t = String(text || ''), now = Date.now(), m;
    if ((m = t.match(/(\d+)\s*분\s*전/))) return new Date(now - Number(m[1]) * 60000);
    if ((m = t.match(/(\d+)\s*시간\s*전/))) return new Date(now - Number(m[1]) * 3600000);
    if ((m = t.match(/(\d+)\s*일\s*전/))) return new Date(now - Number(m[1]) * 86400000);
    if ((m = t.match(/(20\d\d)\.(\d{1,2})\.(\d{1,2})/))) {
      return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    }
    return null;
  }
  function parseNaverItems(htmlText, feed) {
    var text = String(htmlText || '');
    /* Sebagian proksi membungkus HTML di JSON {contents: "..."}. */
    if (text.trim().charAt(0) === '{') {
      try {
        var wrapped = JSON.parse(text);
        if (wrapped && wrapped.contents) text = String(wrapped.contents);
      } catch (e) { /* bukan JSON: lanjut sebagai HTML */ }
    }
    var doc = new DOMParser().parseFromString(text, 'text/html');
    var titleAnchors = doc.querySelectorAll('a[data-heatmap-target=".title"]');
    if (!titleAnchors.length) throw new Error('hasil Naver kosong');
    var byHref = {};
    doc.querySelectorAll('a[data-heatmap-target=".body"]').forEach(function (a) {
      byHref[a.getAttribute('href') || ''] = (a.textContent || '').replace(/\s+/g, ' ').trim();
    });
    var out = [], seenHref = {};
    titleAnchors.forEach(function (a) {
      if (out.length >= 10) return;
      var href = a.getAttribute('href') || '';
      var title = (a.textContent || '').replace(/\s+/g, ' ').trim();
      if (!href || !title || seenHref[href]) return;
      seenHref[href] = true;
      /* Naik ke wadah berita yang memuat sumber (.prof) dan waktu. */
      var node = a, source = '', when = null;
      for (var up = 0; up < 8 && node; up++) {
        node = node.parentElement;
        if (!node) break;
        var prof = node.querySelectorAll('a[data-heatmap-target=".prof"]');
        for (var i = 0; i < prof.length; i++) {
          var profText = (prof[i].textContent || '').replace(/\s+/g, ' ').trim();
          if (profText) source = profText;
        }
        when = naverRelativeDate(node.textContent || '');
        if (source && when) break;
      }
      out.push(normalize({
        title: title, link: href,
        pubDate: when ? when.toISOString() : '',
        description: byHref[href] || '', source: source || 'Naver News'
      }, feed));
    });
    var items = out.filter(Boolean);
    if (!items.length) throw new Error('hasil Naver tidak ada yang cocok');
    return items;
  }
  /* Cache per-feed: hasil tiap feed disimpan sendiri. Feed yang gagal
     memakai hasil terakhirnya (stale) alih-alih hilang dari daftar, dan
     muat awal memakai cache segar <30 menit tanpa menembak jaringan.
     Vonis lapangan v2.0: 9 feed ditembak bersamaan membuat rss2json
     menjawab 429/503 beruntun dan hampir semua kategori kosong. */
  var FEED_FRESH_MS = 30 * 60 * 1000;
  var FEED_STALE_MS = 24 * 3600 * 1000;
  function feedCacheSignature(feed) {
    return feed && feed.signature ? feed.signature :
      (feed && feed.national ? 'nasional' : activeRegionSignature());
  }
  function loadFeedCacheRoot() {
    try {
      var c = JSON.parse(localStorage.getItem(FEED_CACHE_KEY) || 'null');
      if (c && c.bySignature && typeof c.bySignature === 'object') return c;
    } catch (e) {}
    return { bySignature: {} };
  }
  function saveFeedCacheEntry(feed, items) {
    try {
      /* Kunci cache adalah tanda tangan wilayah feed itu sendiri,
         bukan wilayah aktif saat fetch selesai. Feed Eumseong lama
         tidak bisa lagi tersimpan sebagai cache Ansan/Jepang. */
      var signature = feedCacheSignature(feed);
      var root = loadFeedCacheRoot();
      if (!root.bySignature[signature]) root.bySignature[signature] = { feeds: {} };
      root.bySignature[signature].feeds[feed.id] =
        { at: new Date().toISOString(), items: items, query: feed.query };
      var signatures = Object.keys(root.bySignature);
      if (signatures.length > 6) {
        signatures.filter(function (sig) {
          return sig !== signature && sig !== 'nasional';
        }).slice(0, signatures.length - 6).forEach(function (sig) {
          delete root.bySignature[sig];
        });
      }
      localStorage.setItem(FEED_CACHE_KEY, JSON.stringify(root));
      localStorage.removeItem(OLD_FEED_CACHE_KEY);
    } catch (e) { /* cache penuh: abaikan */ }
  }
  function cachedFeedItems(feed, maxAgeMs) {
    /* Hanya cache tanda tangan yang sama persis. Akar bug v4.0:
       fallback lama membaca cache per-feed wilayah sebelumnya
       (Eumseong) untuk manual Ansan/GPS Jepang karena id feed sama,
       sehingga berita tidak pernah mengikuti wilayah baru. */
    var signature = feedCacheSignature(feed);
    var bucket = loadFeedCacheRoot().bySignature[signature];
    var entry = bucket && bucket.feeds ? bucket.feeds[feed.id] : null;
    if (!entry || !Array.isArray(entry.items) || !entry.items.length) return null;
    if (entry.query && entry.query !== feed.query) return null;
    var age = Date.now() - new Date(entry.at).getTime();
    if (!isFinite(age) || age > maxAgeMs) return null;
    var items = entry.items.filter(function (it) {
      return !it.national ||
        isNationalRelevant(it.cat, (it.titleKo || '') + ' ' + (it.descKo || ''));
    });
    if (!items.length) return null;
    return { items: items, at: entry.at, age: age, signature: signature };
  }
  function delay(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
  /* rss2json anonim mudah kena batas: sekali 429/503, feed berikutnya
     melewati rss2json selama masa dingin dan langsung ke proksi lain,
     bukan menembak batas yang sama berulang-ulang. */
  var rss2jsonCooldownUntil = 0;
  /* Di APK, aset disajikan MainActivity pada origin
     https://appassets.androidplatform.net dan RSS diambil native lewat
     /proxy (tanpa CORS, tanpa kuota proksi publik). Di web jalur ini
     tidak ada, proksi publik tetap dipakai. Bug v3.0: APK memuat aset
     dari file:// sehingga origin fetch null dan semua jalur berita
     gagal, padahal versi web beritanya keluar. */
  var IS_APK = IS_APK_ORIGIN;
  function fetchFeed(feed, seq) {
    var isNaver = feed.provider === 'naver';
    var rss = isNaver ? naverUrl(feed) : feedUrl(feed.query, feed);
    var parse = isNaver ? parseNaverItems : parseXmlItems;
    var attempts = [];
    if (IS_APK) {
      /* APK native: Google RSS dan pencarian Naver sama-sama diambil
         MainActivity lewat /proxy (izin domain diperluas v3.2), tanpa
         CORS dan tanpa kuota proksi publik. */
      attempts.push({ name: 'APK native', run: function () {
        return timeoutFetch('/proxy?url=' + encodeURIComponent(rss), 15000)
          .then(function (r) { return r.text(); })
          .then(function (t) {
            try { return parse(t, feed); }
            catch (e) {
              var head = String(t || '').replace(/\s+/g, ' ').slice(0, 60);
              throw new Error(e.message + ' [isi awal: ' + head + ']');
            }
          });
      } });
    }
    if (isNaver) {
      /* Web: Naver tidak mengirim CORS, jadi lewat proksi publik yang
         sama seperti RSS. Proksi itu rapuh (terbukti 401/408/522 dari
         sandbox); feed Naver yang gagal memakai cache terakhirnya dan
         berita Google tetap tampil, tidak mengosongkan daftar. */
      /* Diuji langsung 15 Des 2026 dengan Origin web: pencarian
         Naver hidup lewat cors.tools (200, ACAO *) dan proxy.cors.dev
         (200, ACAO origin; sekali 403 saat diuji ulang, jadi keduanya
         diadu). corsproxy.link/.net menjawab 403 untuk Naver (IP-nya
         diblokir Naver), AllOrigins timeout/500, Codetabs 521/putus:
         ketiganya dibuang dari jalur Naver web v3.5. */
      attempts = attempts.concat([
        { name: 'cors.tools', run: function () {
            return timeoutFetch('https://cors.tools/proxy?url=' + encodeURIComponent(rss), 9000)
              .then(function (r) { return r.text(); })
              .then(function (t) { return parseNaverItems(t, feed); });
          } },
        { name: 'proxy.cors.dev', run: function () {
            return timeoutFetch('https://proxy.cors.dev/' + rss, 9000)
              .then(function (r) { return r.text(); })
              .then(function (t) { return parseNaverItems(t, feed); });
          } }
      ]);
    } else attempts = attempts.concat([
      /* Diuji langsung 15 Des 2026 dengan Origin web: RSS Google
         hidup cepat lewat corsproxy.link dan corsproxy.net (200,
         ACAO *, 15 item, ~0,7 detik). proxy.cors.dev dan cors.tools
         dijawab Google 503 "Sorry" (IP proksinya diblokir Google),
         AllOrigins timeout/500, Codetabs 521/putus, corsproxy.io
         dan cors.lol 401 butuh kunci: semua dibuang dari jalur RSS
         web v3.5. rss2json tetap cadangan terakhir (kuota anonimnya
         cepat 429, tetapi kadang hidup). */
      { name: 'corsproxy.link', run: function () {
          return timeoutFetch('https://corsproxy.link/?url=' + encodeURIComponent(rss), 8000)
            .then(function (r) { return r.text(); })
            .then(function (t) { return parseXmlItems(t, feed); });
        } },
      { name: 'corsproxy.net', run: function () {
          return timeoutFetch('https://corsproxy.net/?url=' + encodeURIComponent(rss), 8000)
            .then(function (r) { return r.text(); })
            .then(function (t) { return parseXmlItems(t, feed); });
        } },
      { name: 'rss2json', run: function () {
          /* JANGAN throw sinkron di sini: lemparan sinkron dari run()
             lolos dari .catch tryNext, membunuh seluruh penjadwal feed
             dan membuang hasil feed yang sudah berhasil (akar bug
             lapangan 10.10, diagnosis "1/3 feed gagal" tetapi daftar
             kosong). Selalu kembalikan promise yang reject. */
          if (Date.now() < rss2jsonCooldownUntil) {
            return Promise.reject(new Error('HTTP 429 (masa dingin)'));
          }
          return timeoutFetch('https://api.rss2json.com/v1/api.json?rss_url=' +
              encodeURIComponent(rss) + '&count=10', 6000)
            .then(function (r) { return r.json(); })
            .then(function (j) {
              if (!j || j.status !== 'ok' || !Array.isArray(j.items)) throw new Error('rss2json bukan ok');
              return j.items.map(function (it) {
                return normalize({ title: it.title, link: it.link, pubDate: it.pubDate,
                  description: it.description, source: '' }, feed);
              }).filter(Boolean);
            });
        } },
    ]);
    var errors = [];
    function isCurrent() { return seq == null || seq === newsSeq; }
    function tryNext(i, retried) {
      if (!isCurrent()) return Promise.resolve([]);
      if (i >= attempts.length) return Promise.reject(new Error(errors.join('; ')));
      /* Promise.resolve().then(run): lemparan sinkron apa pun dari
         run() menjadi rejection yang tertangkap .catch di bawah,
         bukan membunuh penjadwal (bug v3.3). */
      return Promise.resolve().then(function () { return attempts[i].run(); })
        .then(function (items) {
        if (!isCurrent()) return [];
        if (!items.length) throw new Error('kosong');
        state.feedLog.push({ label: feed.label, ok: true, via: attempts[i].name, count: items.length,
          query: feed.query, signature: feedCacheSignature(feed) });
        saveFeedCacheEntry(feed, items);
        return items;
      }).catch(function (e) {
        var msg = e && e.message ? e.message : String(e);
        /* Jalur native dicoba dua kali sebelum menyerah ke proksi:
           kegagalan sesaat jaringan seluler tidak boleh mengosongkan
           semua feed (vonis lapangan 10.04, semua jalur gagal). */
        if (attempts[i].name === 'APK native' && !retried) {
          return delay(900).then(function () { return tryNext(i, true); });
        }
        /* Coba ulang terbatas dengan backoff hanya untuk 429/503 rss2json,
           satu kali; bila tetap kena batas, masa dingin untuk feed lain. */
        if (attempts[i].name === 'rss2json' && /HTTP (429|503)/.test(msg)) {
          if (!retried && Date.now() >= rss2jsonCooldownUntil) {
            return delay(1500 + Math.random() * 700).then(function () { return tryNext(i, true); });
          }
          rss2jsonCooldownUntil = Date.now() + 60000;
        }
        errors.push(attempts[i].name + ' gagal (' + msg + ')');
        return tryNext(i + 1, false);
      });
    }
    /* Web: jalur diadu berjenjang (jalur berikutnya mulai 2,5 detik
       kemudian bila yang sebelumnya belum selesai), yang pertama
       berhasil menang. Berurutan penuh membuat satu proksi lambat
       menahan semua feed dan web terasa error, padahal jalur lain
       hidup. APK tetap berurutan: native dulu, proksi cadangan. */
    function raceAttempts() {
      return new Promise(function (resolve, reject) {
        var settled = false, started = 0, failed = 0;
        function startNext() {
          if (settled || started >= attempts.length) return;
          var i = started++;
          Promise.resolve().then(function () { return attempts[i].run(); })
            .then(function (items) {
              if (settled || !isCurrent()) return;
              if (!items.length) throw new Error('kosong');
              settled = true;
              state.feedLog.push({ label: feed.label, ok: true,
                via: attempts[i].name, count: items.length,
                query: feed.query, signature: feedCacheSignature(feed) });
              saveFeedCacheEntry(feed, items);
              resolve(items);
            }).catch(function (e) {
              var msg = e && e.message ? e.message : String(e);
              if (attempts[i].name === 'rss2json' && /HTTP (429|503)/.test(msg)) {
                rss2jsonCooldownUntil = Date.now() + 60000;
              }
              errors.push(attempts[i].name + ' gagal (' + msg + ')');
              failed++;
              if (!settled && failed >= attempts.length) {
                settled = true;
                reject(new Error(errors.join('; ')));
              } else if (!settled && started < attempts.length &&
                         failed >= started) {
                startNext();
              }
            });
          if (started < attempts.length) {
            setTimeout(function () { if (!settled) startNext(); }, 2500);
          }
        }
        startNext();
      });
    }
    return (IS_APK ? tryNext(0, false) : raceAttempts()).catch(function (e) {
      if (!isCurrent()) return [];
      var stale = cachedFeedItems(feed, FEED_STALE_MS);
      if (stale) {
        state.staleFeeds++;
        state.feedLog.push({ label: feed.label, ok: false, stale: true,
          count: stale.items.length, error: e.message });
        return stale.items;
      }
      state.feedLog.push({ label: feed.label, ok: false, error: e.message });
      return [];
    });
  }
  /* Penjadwal feed: prioritas darurat/wilayah dulu, maksimal 2 feed
     bersamaan, jeda antar-mulai agar proksi gratis tidak dihantam.
     Cache segar dipakai tanpa jaringan kecuali muat ulang manual. */
  function fetchAllFeeds(force, onProgress, seq) {
    var feeds = FEEDS.slice().sort(function (a, b) {
      return (a.priority || 9) - (b.priority || 9);
    });
    var groups = feeds.map(function () { return []; });
    var queue = [];
    feeds.forEach(function (feed, i) {
      var fresh = force ? null : cachedFeedItems(feed, FEED_FRESH_MS);
      if (fresh) {
        groups[i] = fresh.items;
        state.cachedFeeds++;
        state.feedLog.push({ label: feed.label, ok: true, via: 'cache segar', count: fresh.items.length,
          query: feed.query, signature: feedCacheSignature(feed) });
      } else queue.push(i);
    });
    var idx = 0;
    function worker() {
      if ((seq != null && seq !== newsSeq) || idx >= queue.length) return Promise.resolve();
      var i = queue[idx++];
      var started = Date.now();
      /* Satu feed gagal total tidak boleh membunuh penjadwal dan
         membuang hasil feed lain yang sudah berhasil: tangkap di
         sini, catat, lanjut ke feed berikutnya. Hasil parsial
         langsung dilaporkan agar kartu tampil begitu ada berita. */
      return Promise.resolve().then(function () { return fetchFeed(feeds[i], seq); })
        .then(function (items) { groups[i] = items || []; })
        .catch(function (e) {
          groups[i] = [];
          state.feedLog.push({ label: feeds[i].label, ok: false,
            error: 'penjadwal: ' + (e && e.message ? e.message : String(e)) });
        })
        .then(function () {
          if (onProgress && (seq == null || seq === newsSeq)) {
            try { onProgress(groups); } catch (e) {}
          }
          var wait = Math.max(0, 650 - (Date.now() - started));
          return delay(wait).then(worker);
        });
    }
    var workers = [];
    for (var w = 0; w < Math.min(2, queue.length); w++) {
      workers.push(delay(w * 650).then(worker));
    }
    if (onProgress) { try { onProgress(groups); } catch (e) {} }
    return Promise.all(workers).then(function () { return groups; },
      function () { return groups; });
  }

  function detectRegion(text, fallback, regionsArg) {
    /* Wilayah spesifik dulu, induk terakhir, agar berita desa tidak tertelan kabupaten. */
    var regions = regionsArg || activeRegions();
    var order = [regions[0], regions[2], regions[1]];
    for (var i = 0; i < order.length; i++) {
      var core = coreLocal(order[i].local);
      if (core && text.indexOf(core) >= 0) return order[i].id;
    }
    return fallback || 'wilayah2';
  }
  function isAlertText(text, profile) {
    var terms = (profile || activeProfile()).alertTerms, lower = text.toLowerCase();
    for (var i = 0; i < terms.length; i++) {
      if (text.indexOf(terms[i]) >= 0 || lower.indexOf(terms[i].toLowerCase()) >= 0) return true;
    }
    return false;
  }
  function detectKeywords(text, profile) {
    var found = [], cats = {}, lower = text.toLowerCase();
    KEYWORDS.forEach(function (k) {
      if (lower.indexOf(k[0].toLowerCase()) >= 0 && found.indexOf(k[1]) < 0) { found.push(k[1]); cats[k[2]] = true; }
    });
    if (isAlertText(text, profile)) cats.darurat = true;
    /* Peringatan cuaca (호우경보/대설/주의보) masuk kategori Cuaca &
       peringatan, bukan tertelan Peringatan darurat. Zona peringatan
       tetap menampilkannya lewat isAlert. Darurat dipertahankan bila
       ada unsur non-cuaca (재난문자/지진/실종/산불 dst.). */
    if (cats.cuaca && cats.darurat &&
        !/(재난문자|긴급재난|지진|실종|앰버|산불|緊急速報|地震|津波|行方不明|gempa|tsunami|orang hilang|evakuasi)/.test(text)) {
      delete cats.darurat;
    }
    /* 국립소방병원 dibuka adalah berita rumah sakit, bukan kebakaran:
       kata 소방 saja tidak membuat kategori keselamatan bila tidak ada
       insiden (화재/사고/사망/부상/대피) dan konteksnya 병원/개장/오픈. */
    if (cats.keselamatan && /(병원|病院|개장|오픈|開院|オープン)/.test(text) &&
        !/(화재|사고|사망|숨져|부상|대피|火災|事故|死亡|避難)/.test(text)) {
      delete cats.keselamatan;
    }
    var cat = 'lokal';
    for (var i = 0; i < CAT_PRIORITY.length; i++) if (cats[CAT_PRIORITY[i]]) { cat = CAT_PRIORITY[i]; break; }
    return { words: found.slice(0, 5), cat: cat, cats: cats };
  }
  function splitSource(title, source) {
    var t = stripHtml(title), src = stripHtml(source || '');
    var m = t.match(/^(.*)\s[-–]\s([^-–]{2,40})$/);
    if (m && /[\uac00-\ud7a3\u3040-\u30ff\u4e00-\u9fffA-Za-z]/.test(m[2])) {
      if (!src) src = m[2].trim(); t = m[1].trim();
    }
    return { title: t, source: src };
  }
  /* Ringkasan Google News sering hanya "<judul> <sumber>". Buang pengulangan
     judul dan nama sumber; sisa yang terlalu pendek dianggap tidak ada
     ringkasan, agar lembar baca tidak menampilkan judul dua kali. */
  function cleanDesc(desc, title, source) {
    var d = stripHtml(desc || '').replace(/\s+/g, ' ').trim();
    if (!d) return '';
    if (d.indexOf(title) === 0) d = d.slice(title.length).trim();
    d = d.replace(/^[\s\-–—·|]+/, '').trim();
    if (source && d === source) return '';
    if (source && d.slice(-source.length) === source) {
      d = d.slice(0, -source.length).replace(/[\s\-–—·|]+$/, '').trim();
    }
    if (d === title || d.length < 25) return '';
    return d;
  }
  /* Saringan relevansi kategori nasional. Vonis lapangan: berita PMI
     melenceng ke Bank Sentral Korea borong emas karena kueri longgar
     hanya menyebut Korea. Hasil wajib benar-benar soal pekerja migran
     Indonesia di Korea (atau visa/pekerja asing untuk kategori visa),
     bukan sekadar menyebut Korea. */
  function isPmiRelevant(text) {
    var t = String(text || ''), low = t.toLowerCase();
    /* Judul Korea sering memakai singkatan 인니 dan frasa 주한
       (di Korea) tanpa kata 한국, mis. "주한 인니 노동자 대상…"
       (data asli 14 Des 2026, satu dari hanya dua hasil feed PMI
       Korea). Kueri feed-nya sendiri sudah terlingkup pekerja
       Indonesia, jadi konteks 한국 tidak wajib ada di judul. */
    var koreanWorker = /(인도네시아|인니)/.test(t) &&
      /(근로자|이주노동자|노동자|이주|취업)/.test(t);
    var koreanRemittance = t.indexOf('인도네시아') >= 0 &&
      /(한국|주한)/.test(t) && /송금/.test(t);
    var indoWorker = /(pekerja migran|buruh migran|pekerja indonesia|tki\b)/.test(low) ||
      /\bpmi\b/.test(low);
    var indoIdentity = /(indonesia|wni)/.test(low) || /\bpmi\b/.test(low);
    var koreaContext = /(korea|korsel|한국|e-9|고용허가제)/.test(low);
    return koreanWorker || koreanRemittance ||
      (indoWorker && indoIdentity && koreaContext);
  }
  function isVisaRelevant(text) {
    return /(고용허가제|고용허가|E-9|E-7|외국인\s*근로자|외국인\s*고용|외국인력|방문취업|이주노동자|체류자격)/i.test(String(text || ''));
  }
  function isNationalRelevant(cat, text) {
    if (cat === 'pmi') return isPmiRelevant(text);
    if (cat === 'visa') return isVisaRelevant(text);
    return true;
  }
  function normalize(raw, feed) {
    if (!raw || !raw.title || !raw.link) return null;
    var parts = splitSource(raw.title, raw.source);
    var desc = cleanDesc(raw.description, parts.title, parts.source);
    if (feed.national && !isNationalRelevant(feed.cat, parts.title + ' ' + desc)) return null;
    var text = parts.title + ' ' + desc;
    var kw = detectKeywords(text, feed.profile);
    var date = raw.pubDate ? new Date(raw.pubDate) : null;
    /* Feed nasional membawa bahasa dan kategorinya sendiri: judul media
       Indonesia tidak diterjemahkan, judul Korea diterjemahkan seperti biasa. */
    /* Feed cuaca berlabel eksplisit, tetapi hasil kueri OR bisa
       meleset (berita 고독사 ikut karena kata cuaca di deskripsi).
       Kata cuaca wajib ada di judul; sisanya kembali ke kategori
       kata kuncinya. */
    var effectiveCat = feed.cat || kw.cat;
    if (feed.cat === 'cuaca') {
      var titleKw = detectKeywords(parts.title, feed.profile);
      if (!(titleKw.cats && titleKw.cats.cuaca)) {
        effectiveCat = kw.cat !== 'cuaca' ? kw.cat : titleKw.cat;
      }
    }
    var lang = feed.lang || (feed.profile && feed.profile.lang) || activeProfile().lang;
    var alreadyId = lang === 'id';
    return {
      /* titleKo/descKo = judul/deskripsi asli bahasa sumber (nama lama agar
         cache versi sebelumnya tetap terbaca), apa pun bahasanya. */
      titleKo: parts.title,
      source: parts.source || (feed.provider === 'naver' ? 'Naver News' : 'Google News'),
      provider: feed.provider === 'naver' ? 'naver' : 'google',
      link: safeUrl(raw.link),
      date: (date && !isNaN(date)) ? date.toISOString() : null,
      descKo: desc.slice(0, 1200),
      region: feed.national ? 'nasional' : detectRegion(text, feed.region, feed.regions),
      regionLabel: feed.national ? feed.regionLabel : null,
      national: !!feed.national,
      cat: effectiveCat, keywords: kw.words, lang: lang,
      isAlert: kw.cat === 'darurat' || !!feed.alertFeed || isAlertText(text, feed.profile),
      titleId: alreadyId ? parts.title : null,
      descId: alreadyId && desc ? desc.slice(0, 1200) : null,
      descState: alreadyId && desc ? 'ok' : 'belum',
      articleId: null, articleState: 'belum',
      transState: alreadyId ? 'ok' : 'menunggu',
      transNote: alreadyId ? 'Berita Bahasa Indonesia' : 'Menerjemahkan judul…'
    };
  }
  /* Judul yang sama dari Google dan Naver sering beda spasi/tanda baca
     atau awalan [지역] saja. Normalkan lalu anggap duplikat bila inti
     judulnya sama atau yang satu memuat yang lain hampir utuh. */
  function titleCore(title) {
    return String(title || '').toLowerCase()
      .replace(/^\s*\[[^\]]{1,20}\]\s*/, '')
      .replace(/[\s\u00a0]+/g, '')
      .replace(/[^a-z0-9\uac00-\ud7a3\u3040-\u30ff\u4e00-\u9fff]/g, '');
  }
  function titlesSimilar(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    var shorter = a.length < b.length ? a : b;
    var longer = a.length < b.length ? b : a;
    return shorter.length >= 12 && longer.indexOf(shorter) >= 0 &&
      shorter.length / longer.length >= 0.7;
  }
  function dedupe(items) {
    var out = [], cores = [];
    items.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
    items.forEach(function (it) {
      var core = titleCore(it.titleKo);
      for (var i = 0; i < cores.length; i++) {
        if (titlesSimilar(core, cores[i])) {
          /* Utamakan versi Naver: tautannya langsung ke media, isi
             artikelnya bisa diambil. Tautan Google News hanya halaman
             pengalih, isinya hampir tidak pernah terambil (vonis
             lapangan: lembar baca hanya judul). */
          if (out[i].provider !== 'naver' && it.provider === 'naver') {
            if (!it.descKo && out[i].descKo) it.descKo = out[i].descKo;
            out[i] = it;
          } else if (!out[i].descKo && it.descKo) out[i] = it;
          return;
        }
      }
      cores.push(core); out.push(it);
    });
    if (out.length <= 100) return out;
    /* Batas 100 tidak boleh memotong kategori yang beritanya lebih
       jarang/lebih lama: 15-17 feed menghasilkan 200+ berita dan
       100 terbaru didominasi berita lokal hari ini, sehingga PMI
       (berita 10-12 Des) dan cuaca (12-13 Des) hilang seluruhnya
       walau feed-nya berhasil (screenshot v3.7: 100 terambil,
       chip PMI/Cuaca 0). Cadangkan sampai 10 teratas per kategori
       dulu, baru isi sisanya dengan yang terbaru. */
    var chosen = {}, selected = [];
    CAT_PRIORITY.concat(['lokal']).forEach(function (cat) {
      var taken = 0;
      out.forEach(function (it, i) {
        if (taken >= 10 || chosen[i] || it.cat !== cat) return;
        chosen[i] = true; selected.push(it); taken++;
      });
    });
    out.forEach(function (it, i) {
      if (selected.length >= 100 || chosen[i]) return;
      chosen[i] = true; selected.push(it);
    });
    return selected.sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || ''));
    }).slice(0, 100);
  }

  /* ---------- Terjemahan berlapis + cache + fallback kamus ----------
     Akar masalah v1.2 di lapangan: hanya MyMemory (kuota anonim 5.000
     karakter/hari per IP, mudah habis di IP bersama operator), diterjemahkan
     BERURUTAN satu per satu, dan layar baru diperbarui setelah semua selesai,
     sehingga judul generik "Berita lokal · …" + "Terjemahan menyusul"
     bertahan lama. Sekarang: beberapa penyedia tanpa kunci dicoba berurutan
     per judul, 5 judul jalan paralel, dan tiap kartu diperbarui begitu
     judulnya jadi. Urutan atas permintaan Wahyu: Papago (Naver) dulu
     (APK native, web lewat corsproxy.link), lalu MyMemory, Google
     Translate hanya cadangan terakhir. LibreTranslate dibuang v3.5
     (semua host publiknya mati/timeout). Penyedia yang gagal 3 kali
     beruntun berpendinginan 60 detik (circuit breaker), bukan mati
     sesesi. */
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
  function scriptRatio(s) {
    /* Hangul + kana + kanji/hanzi: hasil terjemahan yang masih dominan aksara
       sumber berarti belum diterjemahkan. */
    var n = (String(s).match(/[\uac00-\ud7a3\u3040-\u30ff\u4e00-\u9fff]/g) || []).length;
    return n / Math.max(1, String(s).length);
  }
  /* Kamus perbaikan istilah resmi: terjemahan mesin sering keliru makna
     untuk nama lembaga Korea. Contoh lapangan: 국립소방병원 menjadi
     "Rumah Sakit Kebakaran Nasional", seharusnya Rumah Sakit Pemadam
     Kebakaran Nasional. Perbaikan hanya bila istilah sumbernya ada. */
  var TERM_FIXES = [
    [/소방병원/, /rumah sakit kebakaran/gi, 'Rumah Sakit Pemadam Kebakaran'],
    [/소방/, /rumah sakit kebakaran/gi, 'Rumah Sakit Pemadam Kebakaran'],
    [/소방/, /kebakaran nasional/gi, 'Pemadam Kebakaran Nasional'],
    [/소방서/, /stasiun (pemadam )?kebakaran/gi, 'kantor pemadam kebakaran'],
    [/소방청/, /badan kebakaran( nasional)?/gi, 'Badan Pemadam Kebakaran Korea'],
    [/소방청/, /departemen kebakaran/gi, 'Badan Pemadam Kebakaran Korea'],
    [/소방/, /departemen kebakaran/gi, 'dinas pemadam kebakaran'],
    [/소방관/, /petugas kebakaran/gi, 'petugas pemadam kebakaran'],
    [/고용허가제/, /sistem izin (kerja|mempekerjakan)( asing)?(\s*\(EPS\))?/gi, 'sistem izin kerja (EPS)'],
    [/고용허가제/, /izin mempekerjakan(\s*\(EPS\))?/gi, 'sistem izin kerja (EPS)'],
    [/방문취업/, /kunjungan pekerjaan(\s*\(H-2\))?/gi, 'visa kunjungan kerja (H-2)'],
    [/방문취업/, /pekerjaan kunjungan(\s*\(H-2\))?/gi, 'visa kunjungan kerja (H-2)'],
    [/외국인등록증/, /kartu pendaftaran (orang )?asing/gi, 'kartu registrasi orang asing (ARC)'],
    [/체류자격/, /kualifikasi tinggal/gi, 'status tinggal (visa)'],
    [/체류기간/, /periode tinggal/gi, 'masa tinggal'],
    [/군청/, /kantor daerah/gi, 'kantor kabupaten'],
    [/도청/, /kantor provinsi/gi, 'kantor pemerintah provinsi'],
    [/시청/, /balai kota/gi, 'kantor kota'],
    [/주민센터/, /pusat penduduk/gi, 'kantor layanan warga (주민센터)'],
    [/보건소/, /pusat kesehatan/gi, 'dinas kesehatan setempat (보건소)'],
    [/응급실/, /ruang gawat darurat/gi, 'IGD'],
    [/중환자실/, /ruang perawatan intensif/gi, 'ICU'],
    [/인공신장실/, /ruang ginjal buatan/gi, 'ruang hemodialisis (ginjal buatan)'],
    [/퇴직금/, /uang pensiun/gi, 'pesangon'],
    [/최저임금/, /upah minimum/gi, 'upah minimum'],
    [/근로계약/, /kontrak tenaga kerja/gi, 'kontrak kerja'],
    [/사업장/, /tempat bisnis/gi, 'tempat kerja'],
    [/기숙사/, /asrama/gi, 'asrama'],
    [/산재/, /kecelakaan industri/gi, 'kecelakaan kerja'],
    [/재난문자/, /pesan bencana/gi, 'pesan peringatan darurat (재난문자)'],
    [/호우경보/, /peringatan hujan (deras|lebat)/gi, 'peringatan hujan lebat'],
    [/대설경보/, /peringatan salju (deras|lebat)/gi, 'peringatan salju lebat'],
    [/한파경보/, /peringatan gelombang dingin/gi, 'peringatan gelombang dingin'],
    [/미세먼지/, /debu halus/gi, 'debu halus (PM)'],
    [/실종/, /orang yang hilang/gi, 'orang hilang'],
    [/음성군/, /kabupaten Eumseong/gi, 'Eumseong-gun'],
    [/금왕읍/, /kota Geumwang/gi, 'Geumwang-eup'],
    [/대소읍/, /kota Daeso/gi, 'Daeso-eup']
  ];
  function fixTranslationTerms(text, source) {
    var out = String(text || ''), src = String(source || '');
    TERM_FIXES.forEach(function (row) {
      if (row[0].test(src)) out = out.replace(row[1], row[2]);
    });
    /* Papago sudah menulis "(EPS)" sesudah terjemahannya; penggantian
       kamus di atas lalu menggandakannya menjadi "(EPS) (EPS)"
       (kartu Visa v3.7). Runtuhkan kurung ganda yang sama persis,
       termasuk dari cache terjemahan lama. */
    var prev;
    do {
      prev = out;
      out = out.replace(/(\([^()]{1,24}\))\s*\1/gi, '$1');
    } while (out !== prev);
    return out;
  }
  function validTranslation(t, source) {
    t = stripHtml(t || '').trim();
    if (!t || t === source) return null;
    if (/QUERY LENGTH|INVALID|QUOTA|MYMEMORY WARNING|YOU USED ALL|TOO MANY REQUESTS/i.test(t)) return null;
    /* Nama tempat setempat boleh tersisa, tetapi hasil harus dominan Latin. */
    if (!/[A-Za-z]{3,}/.test(t) || scriptRatio(t) > 0.5) return null;
    return fixTranslationTerms(t, source);
  }
  /* Bahasa yang didukung Papago; di luar ini penyedia Papago dilewati
     dan rantai lanjut ke cadangan, bukan memaksa kode yang salah. */
  var PAPAGO_LANGS = { ko: 'ko', en: 'en', 'en-GB': 'en', ja: 'ja',
    'zh-CN': 'zh-CN', 'zh-TW': 'zh-TW', zh: 'zh-CN', vi: 'vi', th: 'th',
    fr: 'fr', es: 'es', ru: 'ru', de: 'de', it: 'it' };
  function papagoLang(lang) { return PAPAGO_LANGS[lang] || null; }
  function papagoUrl(text, lang) {
    return 'https://papago.naver.com/?sk=' + encodeURIComponent(papagoLang(lang) || lang) +
      '&tk=id&st=' + encodeURIComponent(text);
  }
  var TRANS_PROVIDERS = [
    { id: 'papago', label: 'Papago (Naver)', run: function (text, lang) {
        /* Papago, penerjemah Naver, jadi utama atas permintaan Wahyu:
           hasil Google Translate kadang aneh untuk Bahasa Korea.
           Endpoint web Papago tanpa kunci terbukti menjawab dari
           sandbox (POST form source/target/text/dict/useGlossary/
           honorific ke papago.naver.com/api/text/translation, JSON
           translatedText), tetapi TIDAK mengirim header CORS dan
           preflight-nya 403, jadi fetch langsung dari browser web
           ditolak. Di APK, MainActivity mengambilnya native lewat
           /papago di origin appassets (tanpa CORS). Di web percobaan
           langsung ini gagal cepat lalu rantai lanjut ke cadangan;
           itu dinyatakan apa adanya di panel sumber. */
        var src = papagoLang(lang);
        if (!src) throw new Error('papago bahasa tidak didukung: ' + lang);
        if (IS_APK) {
          return timeoutFetch('/papago?source=' + encodeURIComponent(src) +
              '&target=id&text=' + encodeURIComponent(text), 10000)
            .then(function (r) { return r.json(); })
            .then(function (j) {
              if (!j || !j.translatedText) throw new Error('format papago');
              return j.translatedText;
            });
        }
        var body = new URLSearchParams();
        body.append('source', src); body.append('target', 'id');
        body.append('text', text); body.append('dict', 'false');
        body.append('useGlossary', 'false'); body.append('honorific', 'false');
        /* Web v3.5: Papago langsung ditolak CORS, tetapi POST yang
           sama lewat proksi terbukti hidup dari uji langsung (200,
           ACAO *, JSON translatedText). v3.7: satu proksi saja rapuh
           (corsproxy.link putus di tengah saat audit inews365 dan
           seluruh terjemahan isi gagal), jadi tiga jalur dicoba
           berurutan: corsproxy.net, cors.tools, corsproxy.link,
           semuanya terbukti menjawab POST Papago 15 Des 2026. */
        var papagoTarget = encodeURIComponent(
          'https://papago.naver.com/api/text/translation');
        var papagoProxies = [
          'https://corsproxy.net/?url=' + papagoTarget,
          'https://cors.tools/proxy?url=' + papagoTarget,
          'https://corsproxy.link/?url=' + papagoTarget
        ];
        function tryPapagoProxy(i) {
          if (i >= papagoProxies.length) throw new Error('papago web gagal');
          return timeoutFetch(papagoProxies[i], 10000, {
            method: 'POST', body: body
          }).then(function (r) { return r.json(); }).then(function (j) {
            if (!j || !j.translatedText) throw new Error('format papago');
            return j.translatedText;
          }).catch(function () { return tryPapagoProxy(i + 1); });
        }
        return tryPapagoProxy(0);
      } },
    { id: 'mymemory', label: 'MyMemory', run: function (text, lang) {
        var url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text.slice(0, 500)) +
          '&langpair=' + encodeURIComponent(lang + '|id');
        return timeoutFetch(url, 5000).then(function (r) { return r.json(); }).then(function (j) {
          /* MyMemory menjawab HTTP 200 juga saat kuota habis; status ada di body. */
          if (!j || Number(j.responseStatus) !== 200) {
            throw new Error('mymemory status ' + (j && j.responseStatus));
          }
          return j.responseData && j.responseData.translatedText;
        });
      } },
    { id: 'google', label: 'Google Translate', run: function (text, lang) {
        /* Endpoint gtx tanpa kunci, CORS terbuka di Chromium. Tidak resmi,
           bisa dibatasi Google sewaktu-waktu, karena itu berlapis di bawah. */
        var url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=' +
          encodeURIComponent(lang) + '&tl=id&dt=t&q=' + encodeURIComponent(text);
        return timeoutFetch(url, 6000).then(function (r) { return r.json(); }).then(function (j) {
          if (!j || !Array.isArray(j[0])) throw new Error('format google');
          return j[0].map(function (seg) { return seg && seg[0] ? seg[0] : ''; }).join('');
        });
      } }
  ];
  var providerFails = {};
  var providerCooldownUntil = {};
  /* Teks panjang dipecah per kalimat (maks ~420 karakter per potongan,
     batas aman penyedia tanpa kunci) dan SEMUA potongan diterjemahkan.
     Sebelumnya paragraf dipotong 500 karakter dan MyMemory 160 karakter,
     sehingga terjemahan isi terasa terlalu singkat dan kepotong. */
  function splitTextChunks(text, maxLen) {
    var limit = maxLen || 420;
    var sentences = String(text || '').match(/[^.!?。！？\n]+[.!?。！？]?/g) || [String(text || '')];
    var chunks = [], cur = '';
    sentences.forEach(function (raw) {
      var sent = raw.trim();
      if (!sent) return;
      while (sent.length > limit) {
        if (cur) { chunks.push(cur); cur = ''; }
        var cut = sent.lastIndexOf(' ', limit);
        if (cut < limit * 0.5) cut = limit;
        chunks.push(sent.slice(0, cut).trim());
        sent = sent.slice(cut).trim();
      }
      if (cur && (cur.length + 1 + sent.length) > limit) { chunks.push(cur); cur = sent; }
      else cur = cur ? cur + ' ' + sent : sent;
    });
    if (cur) chunks.push(cur);
    return chunks.filter(Boolean);
  }
  function translateText(text, cache, lang, opts) {
    lang = lang || activeProfile().lang;
    if (lang === 'id') return Promise.resolve({ text: text, provider: 'asli' });
    if (String(text).length > 420) {
      var chunks = splitTextChunks(text, 420);
      var results = new Array(chunks.length), nextChunk = 0, chunkProvider = '';
      function chunkWorker() {
        if (nextChunk >= chunks.length) return Promise.resolve();
        var ci = nextChunk++;
        return translateText(chunks[ci], cache, lang, opts).then(function (out) {
          results[ci] = out.text;
          if (!chunkProvider) chunkProvider = out.provider;
          return chunkWorker();
        });
      }
      var chunkWorkers = [];
      for (var cw = 0; cw < Math.min(3, chunks.length); cw++) chunkWorkers.push(chunkWorker());
      return Promise.all(chunkWorkers).then(function () {
        return { text: results.join(' '), provider: chunkProvider || 'cache' };
      });
    }
    /* Cache terjemahan lokal per bahasa sumber. */
    var cacheKey = lang + '|' + text;
    var hit = cache[cacheKey] || (lang === 'ko' ? cache[text] : null);
    if (hit) {
      var cached = (typeof hit === 'string') ? { text: hit, provider: 'cache' } : hit;
      if (cached && cached.text) {
        return Promise.resolve({ text: fixTranslationTerms(cached.text, text),
          provider: cached.provider || 'cache' });
      }
    }
    function tryProvider(i) {
      if (i >= TRANS_PROVIDERS.length) throw new Error('semua penyedia terjemahan gagal');
      var p = TRANS_PROVIDERS[i];
      /* Circuit breaker berpendinginan, bukan mati sesesi: tiga kali
         gagal beruntun menonaktifkan penyedia 60 detik, sesudah itu
         dicoba lagi. Versi lama mematikan Papago sesesi penuh dan
         antrean jatuh ke LibreTranslate yang semua host-nya mati/
         lambat (diuji v3.5), judul macet di "Menerjemahkan judul…". */
      if ((providerFails[p.id] || 0) >= 3) {
        if (Date.now() < (providerCooldownUntil[p.id] || 0)) return tryProvider(i + 1);
        providerFails[p.id] = 0;
      }
      return p.run(text, lang).then(function (raw) {
        var t = validTranslation(raw, text);
        if (!t) throw new Error(p.id + ' hasil tidak sah');
        providerFails[p.id] = 0;
        var out = { text: t, provider: p.label };
        cache[cacheKey] = out; saveTransCache(cache);
        return out;
      }).catch(function () {
        providerFails[p.id] = (providerFails[p.id] || 0) + 1;
        if (providerFails[p.id] >= 3) {
          providerCooldownUntil[p.id] = Date.now() + 60000;
        }
        return tryProvider(i + 1);
      });
    }
    /* Promise.resolve().then agar lemparan sinkron saat semua penyedia kena
       circuit breaker menjadi rejected promise, bukan uncaught error. */
    return Promise.resolve().then(function () { return tryProvider(0); });
  }
  var saveCacheTimer = null;
  function saveCacheSoon(signature) {
    if (saveCacheTimer) return;
    var sig = signature || activeRegionSignature();
    saveCacheTimer = setTimeout(function () {
      saveCacheTimer = null;
      if (sig === activeRegionSignature()) saveCache(sig);
    }, 600);
  }
  function translateItems(items, seq) {
    var cache = loadTransCache();
    /* Peringatan darurat dan kartu teratas diterjemahkan dulu, agar
       yang terlihat pengguna tidak menunggu antrean 100 judul. */
    var queue = items.filter(function (it) { return !it.titleId; })
      .map(function (it, i) { return { it: it, i: i }; })
      .sort(function (a, b) {
        var pa = a.it.cat === 'darurat' ? 0 : 1, pb = b.it.cat === 'darurat' ? 0 : 1;
        return pa - pb || a.i - b.i;
      })
      .slice(0, 100).map(function (x) { return x.it; });
    queue.forEach(function (it) { it.transState = 'menunggu'; it.transNote = 'Menerjemahkan judul…'; });
    var idx = 0, okCount = 0;
    function worker() {
      if ((seq != null && seq !== newsSeq) || idx >= queue.length) return Promise.resolve();
      var it = queue[idx++];
      return translateText(it.titleKo, cache, it.lang || activeProfile().lang).then(function (out) {
        it.titleId = out.text; it.transState = 'ok';
        it.transNote = 'Terjemahan mesin ' + out.provider;
        okCount++;
      }).catch(function () {
        it.titleId = null; it.transState = 'gagal';
        it.transNote = 'Terjemahan mesin gagal — ringkasan kata kunci, judul asli di bawah';
      }).then(function () {
        if (seq != null && seq !== newsSeq) return Promise.resolve();
        updateCard(it); updateReader(it);
        if (it.cat === 'darurat') renderAlerts();
        saveCacheSoon(state.newsSignature);
        return worker();
      });
    }
    var workers = [];
    for (var w = 0; w < Math.min(3, queue.length); w++) workers.push(worker());
    return Promise.all(workers).then(function () {
      if (seq == null || seq === newsSeq) saveCache(state.newsSignature);
      return okCount;
    });
  }
  function keywordSummary(it) {
    /* Tag kartu sudah menyebut wilayah dan kategori; ringkasan cukup
       kata kuncinya agar tidak mengulang hal yang sama. */
    if (it.keywords && it.keywords.length) {
      return 'Kata kunci: ' + it.keywords.join(', ') + '.';
    }
    return CAT_LABEL[it.cat] + ' · ' + itemRegionLabel(it) + '.';
  }

  /* ---------- Cuaca Open-Meteo live + langit beranimasi (v3.9) ----------
     Vonis lapangan: background lama hanya semi-interaktif, kanvas
     digambar sekali, gradasi siang teal hampir selalu sama, hujan/
     salju titik statis, awan/kabut/angin tidak tampil, tidak refresh
     berkala. Sekarang kondisi aktual Open-Meteo (kode cuaca, is_day,
     tutupan awan, hujan/salju, angin + hembusan + arah, suhu,
     matahari terbit/terbenam) diambil ulang tiap sekitar 10 menit,
     saat aplikasi kembali terlihat, saat lokasi/wilayah berubah, dan
     saat muat ulang manual. Kanvas beranimasi halus ~30fps, berhenti
     saat tab tersembunyi, menghormati prefers-reduced-motion, dan
     warna langit berubah nyata menurut kondisi. Bersih elegan:
     tanpa pohon/bukit/karakter. Cache lama hanya cadangan berlabel
     waktu, tidak menyamar live. */
  var WMO = { 0: 'cerah', 1: 'sebagian cerah', 2: 'berawan sebagian', 3: 'berawan', 45: 'berkabut', 48: 'kabut membeku',
    51: 'gerimis ringan', 53: 'gerimis', 55: 'gerimis lebat', 61: 'hujan ringan', 63: 'hujan', 65: 'hujan lebat',
    66: 'hujan membeku', 67: 'hujan membeku lebat', 71: 'salju ringan', 73: 'salju', 75: 'salju lebat', 77: 'butiran salju',
    80: 'hujan sesaat ringan', 81: 'hujan sesaat', 82: 'hujan sesaat lebat', 85: 'salju sesaat', 86: 'salju sesaat lebat',
    95: 'badai petir', 96: 'badai petir beres', 99: 'badai petir beres lebat' };
  var WEATHER_REFRESH_MS = 600000; /* sekitar 10 menit */
  var weatherState = null;
  var weatherSource = 'belum'; /* live | cache | belum */
  var weatherFetch = null, weatherFetchKey = '', weatherLastFetchAt = 0;
  var weatherSeq = 0; /* penanda generasi: fetch mode lama tidak menimpa mode baru */
  var skyRaf = 0, skyLastFrame = 0, skyPalette = null, skyParticles = null;
  var reducedMotion = false;
  try {
    var motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion = !!motionQuery.matches;
    var onMotionChange = function (e) {
      reducedMotion = !!e.matches;
      if (reducedMotion) { stopSky(); drawSkyFrame(performance.now(), true); }
      else startSky();
    };
    if (motionQuery.addEventListener) motionQuery.addEventListener('change', onMotionChange);
    else if (motionQuery.addListener) motionQuery.addListener(onMotionChange);
  } catch (e) {}

  function wnum(v, fallback) {
    var n = Number(v);
    return isFinite(n) ? n : (fallback == null ? 0 : fallback);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function wallMinutes(iso) {
    var m = /T(\d{2}):(\d{2})/.exec(String(iso || ''));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }
  function normalizeWeather(raw, place) {
    if (!raw || typeof raw !== 'object') return null;
    var code = Math.round(wnum(raw.code, 2));
    var cloud = raw.cloud == null
      ? (code === 0 ? 4 : code === 1 ? 24 : code === 2 ? 55 : code === 3 ? 92 : 78)
      : clamp(wnum(raw.cloud), 0, 100);
    return {
      temp: wnum(raw.temp), feels: wnum(raw.feels, raw.temp), code: code,
      isDay: raw.isDay == null ? null : !!raw.isDay,
      cloud: cloud,
      precip: Math.max(0, wnum(raw.precip)),
      rain: Math.max(0, wnum(raw.rain)),
      showers: Math.max(0, wnum(raw.showers)),
      snowfall: Math.max(0, wnum(raw.snowfall)),
      wind: Math.max(0, wnum(raw.wind)),
      windDir: ((wnum(raw.windDir) % 360) + 360) % 360,
      gust: Math.max(0, wnum(raw.gust, raw.wind)),
      min: wnum(raw.min, raw.temp), max: wnum(raw.max, raw.temp),
      sunrise: raw.sunrise == null ? null : wnum(raw.sunrise),
      sunset: raw.sunset == null ? null : wnum(raw.sunset),
      nextSunrise: raw.nextSunrise == null ? null : wnum(raw.nextSunrise),
      tz: cleanText(raw.tz, 60) || activeProfile().tz,
      lat: wnum(raw.lat, place ? place.lat : 0),
      lon: wnum(raw.lon, place ? place.lon : 0),
      place: cleanText(raw.place, 60) || (place ? place.label : ''),
      currentTime: cleanText(raw.currentTime, 40) || null,
      at: cleanText(raw.at, 40) || new Date().toISOString()
    };
  }
  function weatherCondition(w) {
    if (!w) return { kind: 'partly', intensity: 0.25 };
    var c = w.code, p = Math.max(w.precip, w.rain + w.showers);
    if (c >= 95) return { kind: 'thunder', intensity: c >= 96 ? 1 : 0.8 };
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) {
      return { kind: 'snow', intensity: c === 75 || c === 86 ? 1 : c === 73 || c === 85 ? 0.7 : 0.45 };
    }
    if (c === 45 || c === 48) return { kind: 'fog', intensity: c === 48 ? 0.9 : 0.7 };
    if (c >= 51 && c <= 55) return { kind: 'drizzle', intensity: c === 55 ? 0.55 : 0.35 };
    if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) {
      return { kind: 'rain', intensity: clamp(0.45 + p / 4 + (c === 65 || c === 82 ? 0.35 : 0), 0.45, 1) };
    }
    if (c === 3 || w.cloud >= 82) return { kind: 'overcast', intensity: w.cloud / 100 };
    if (c === 2 || w.cloud >= 42) return { kind: 'partly', intensity: w.cloud / 100 };
    return { kind: 'clear', intensity: w.cloud / 100 };
  }
  function weatherWallMinutes(w) {
    var tz = (w && w.tz) || activeProfile().tz;
    try {
      var parts = {};
      new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour12: false,
        hour: '2-digit', minute: '2-digit' })
        .formatToParts(new Date()).forEach(function (part) { parts[part.type] = part.value; });
      if (parts.hour != null) return (Number(parts.hour) % 24) * 60 + Number(parts.minute);
    } catch (e) {}
    var now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }
  function skyPhase(w, mins) {
    if (w && w.sunrise != null && w.sunset != null) {
      if (Math.abs(mins - w.sunrise) <= 50) return 'dawn';
      if (Math.abs(mins - w.sunset) <= 50) return 'dusk';
      return (mins > w.sunrise && mins < w.sunset) ? 'day' : 'night';
    }
    if (w && w.isDay != null) return w.isDay ? 'day' : 'night';
    return (mins >= 360 && mins < 1080) ? 'day' : 'night';
  }
  function compassLabel(deg) {
    var names = ['utara', 'timur laut', 'timur', 'tenggara',
                 'selatan', 'barat daya', 'barat', 'barat laut'];
    return names[Math.round(deg / 45) % 8];
  }
  function weatherClock(w) {
    try {
      return new Date(w.at).toLocaleTimeString('id-ID',
        { hour: '2-digit', minute: '2-digit', timeZone: w.tz }).replace(':', '.');
    } catch (e) { return ''; }
  }
  var WEATHER_ICONS = {
    clearDay: '<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5 5l1.7 1.7M17.3 17.3L19 19M19 5l-1.7 1.7M6.7 17.3L5 19" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    clearNight: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    cloud: '<path d="M7 19h9.5a3.8 3.8 0 0 0 .7-7.5A5.4 5.4 0 0 0 6.8 13 3.4 3.4 0 0 0 7 19Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    partly: '<circle cx="8" cy="8" r="3.1" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7 20h9.5a3.5 3.5 0 0 0 .6-6.95A5 5 0 0 0 7.4 14 3.2 3.2 0 0 0 7 20Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
    rain: '<path d="M7 15h9.5a3.8 3.8 0 0 0 .7-7.5A5.4 5.4 0 0 0 6.8 9 3.4 3.4 0 0 0 7 15Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 18l-.8 2.4M12.4 18l-.8 2.4M16.8 18l-.8 2.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    snow: '<path d="M7 14h9.5a3.8 3.8 0 0 0 .7-7.5A5.4 5.4 0 0 0 6.8 8 3.4 3.4 0 0 0 7 14Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 17.4h.01M12.4 19h.01M16.8 17.4h.01M10.2 20.6h.01M14.6 20.6h.01" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    fog: '<path d="M4 10h13M6.5 13.5h13M4 17h13M8 20.5h10" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    thunder: '<path d="M7 14h9.5a3.8 3.8 0 0 0 .7-7.5A5.4 5.4 0 0 0 6.8 8 3.4 3.4 0 0 0 7 14Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12.6 14.5 10 18.6h2.2L10.8 22l4-4.8h-2.3l1.4-2.7h-1.3Z" fill="currentColor"/>'
  };
  function showWeather(w, source) {
    var active = activeWeather();
    var normalized = normalizeWeather(w, active);
    /* Penjaga terakhir bug cuaca nyangkut kota lama: cuaca yang
       koordinatnya bukan tempat aktif tidak pernah ditampilkan. */
    if (!normalized || !sameWeatherPlace(normalized, active)) return;
    weatherState = normalized;
    weatherSource = source || 'live';
    var s = weatherState, cond = weatherCondition(s);
    var phase = skyPhase(s, weatherWallMinutes(s));
    els['weather-place'].textContent = 'Cuaca ' + s.place;
    els['w-temp'].textContent = Math.round(s.temp) + '°C';
    els['w-desc'].textContent = WMO[s.code] || 'cuaca tidak dikenal';
    var bits = ['Terasa ' + Math.round(s.feels) + '°C',
      'hari ini ' + Math.round(s.min) + '–' + Math.round(s.max) + '°C',
      'awan ' + Math.round(s.cloud) + '%'];
    if (s.snowfall > 0) bits.push('salju ' + s.snowfall.toFixed(1) + ' cm');
    else if (s.precip > 0 || cond.kind === 'rain' || cond.kind === 'drizzle' || cond.kind === 'thunder') {
      bits.push('hujan ' + s.precip.toFixed(1) + ' mm');
    }
    bits.push('angin ' + Math.round(s.wind) + ' km/jam dari ' + compassLabel(s.windDir) +
      (s.gust > s.wind + 3 ? ', hembusan ' + Math.round(s.gust) : ''));
    var jam = weatherClock(s);
    bits.push(source === 'cache'
      ? 'cache ' + jam + ', belum live'
      : 'diperbarui ' + jam + ' · Open-Meteo live');
    els['w-detail'].textContent = bits.join(' · ');
    var icon = document.getElementById('weather-icon');
    if (icon) {
      icon.innerHTML = cond.kind === 'thunder' ? WEATHER_ICONS.thunder
        : cond.kind === 'snow' ? WEATHER_ICONS.snow
        : cond.kind === 'fog' ? WEATHER_ICONS.fog
        : (cond.kind === 'rain' || cond.kind === 'drizzle') ? WEATHER_ICONS.rain
        : cond.kind === 'overcast' ? WEATHER_ICONS.cloud
        : cond.kind === 'partly' ? WEATHER_ICONS.partly
        : phase === 'night' ? WEATHER_ICONS.clearNight : WEATHER_ICONS.clearDay;
    }
    document.documentElement.setAttribute('data-weather-condition', cond.kind);
    document.documentElement.setAttribute('data-weather-phase', phase);
    document.documentElement.setAttribute('data-weather-source', weatherSource);
    startSky();
    pushWidgetData();
  }
  function activeWeather() {
    if (isLocationMode()) {
      return { label: settings.location.label, lat: settings.location.lat,
               lon: settings.location.lon, mode: 'lokasi' };
    }
    /* Jaga-jaga terakhir: cuaca manual yang tidak terikat wilayah
       pertama tidak pernah dipakai, apa pun jalur state-nya. */
    if (!weatherMatchesRegion(settings.weather, settings.regions[0])) {
      settings.weather = defaultWeatherForRegion(settings.regions[0]);
      saveSettings();
    }
    return { label: settings.weather.label, lat: settings.weather.lat,
             lon: settings.weather.lon, mode: 'manual' };
  }
  function sameWeatherPlace(a, b) {
    return !!a && !!b && validCoord(a.lat, a.lon) && validCoord(b.lat, b.lon) &&
      Math.abs(a.lat - b.lat) < 0.05 && Math.abs(a.lon - b.lon) < 0.05;
  }
  function resetWeatherDisplay(place) {
    weatherState = null;
    weatherSource = 'belum';
    els['weather-place'].textContent = 'Cuaca ' + (place ? place.label : activeWeather().label);
    els['w-temp'].textContent = '—°C';
    els['w-desc'].textContent = 'memuat cuaca…';
    els['w-detail'].textContent = 'Sumber: Open-Meteo';
    var icon = document.getElementById('weather-icon');
    if (icon) icon.innerHTML = WEATHER_ICONS.partly;
    document.documentElement.setAttribute('data-weather-source', weatherSource);
    startSky();
    pushWidgetData();
  }

  /* ---------- Widget layar utama Android (v4.3) ----------
     APK punya widget native yang terdeteksi di daftar widget HP.
     Aplikasi meneruskan wilayah aktif, cuaca sekarang, judul berita
     teratas, dan jam pembaruan lewat jembatan native ke
     SharedPreferences setiap berita/cuaca/wilayah berubah dan saat
     aplikasi dibuka; widget membaca simpanan terakhir itu dan
     ketukannya membuka aplikasi. Di web tidak ada bridge, fungsi ini
     diam. Data wilayah lama tidak pernah diteruskan: cuaca hanya
     dipakai bila koordinatnya tempat aktif, judul hanya dari berita
     tanda tangan wilayah aktif, dan ganti wilayah langsung
     meneruskan wilayah baru dengan cuaca/judul kosong sampai data
     barunya terambil. */
  var lastWidgetPayload = '';
  function widgetPayload() {
    var regions = activeRegions();
    var names = regions.slice(0, 2).map(function (r) { return r.label; })
      .filter(function (v, i, a) { return v && a.indexOf(v) === i; });
    if (isLocationMode() && names.indexOf(settings.location.countryName) < 0) {
      names.push(settings.location.countryName);
    }
    var active = activeWeather();
    var w = (weatherState && sameWeatherPlace(weatherState, active))
      ? weatherState : null;
    var wSource = w ? weatherSource : '';
    if (!w) {
      try {
        var cached = normalizeWeather(
          JSON.parse(lsGet(WEATHER_KEY, OLD_KEYS.weather) || 'null'), active);
        if (cached && sameWeatherPlace(cached, active) &&
            placeNameKey(cached.place) === placeNameKey(active.label)) {
          w = cached; wSource = 'cache';
        }
      } catch (e) {}
    }
    var weather = w
      ? Math.round(w.temp) + '°C · ' + (WMO[w.code] || 'cuaca tidak dikenal') +
        ' · terasa ' + Math.round(w.feels) + '°C' +
        (wSource === 'cache' ? ' (cache)' : '')
      : '';
    var top = state.items.length && state.newsSignature === activeRegionSignature()
      ? state.items[0] : null;
    var headline = top
      ? cleanText(top.titleId || (top.lang === 'id' ? top.titleKo : ''), 300)
      : '';
    var updatedAt = 0;
    [state.updatedAt, w ? w.at : null].forEach(function (iso) {
      var ms = iso ? new Date(iso).getTime() : 0;
      if (isFinite(ms) && ms > updatedAt) updatedAt = ms;
    });
    return { region: names.join(' · '), weather: weather,
             headline: headline, updatedAt: updatedAt,
             /* Koordinat wilayah aktif untuk refresh cuaca widget di
                latar (v4.3); 999 = belum sah, job latar diam. */
             lat: validCoord(active.lat, active.lon) ? active.lat : 999,
             lon: validCoord(active.lat, active.lon) ? active.lon : 999 };
  }
  function pushWidgetData() {
    if (!HAS_BRIDGE || !window.AndroidBridge ||
        typeof window.AndroidBridge.updateWidget !== 'function') return;
    var payload = widgetPayload();
    var key = JSON.stringify(payload);
    if (key === lastWidgetPayload) return;
    lastWidgetPayload = key;
    try {
      window.AndroidBridge.updateWidget(payload.region, payload.weather,
        payload.headline, payload.updatedAt, payload.lat, payload.lon);
    } catch (e) { lastWidgetPayload = ''; }
  }
  function ensureWeatherCoords(w0, seq) {
    if (validCoord(w0.lat, w0.lon)) return Promise.resolve(w0);
    var query = isLocationMode() ? settings.location.localName : settings.regions[0].ko;
    return geocode(query).then(function (results) {
      if (seq !== weatherSeq || !results.length) return null;
      var place = results[0];
      if (!isLocationMode()) {
        settings.weather = weatherForRegion(settings.regions[0], place.name,
          place.latitude, place.longitude);
        saveSettings();
        applySettingsToUi();
      }
      return activeWeather();
    }).catch(function () { return null; });
  }
  function loadWeather(force) {
    var w0 = activeWeather();
    var earlyKey = w0.mode + '|' + w0.label + '|' +
      (validCoord(w0.lat, w0.lon) ? w0.lat.toFixed(3) + ',' + w0.lon.toFixed(3) : 'pending');
    if (weatherFetch && weatherFetchKey === earlyKey) return weatherFetch;
    if (!force && weatherState && weatherSource === 'live' &&
        sameWeatherPlace(weatherState, w0) &&
        Date.now() - weatherLastFetchAt < WEATHER_REFRESH_MS - 30000) {
      return Promise.resolve(weatherState);
    }
    var seq = ++weatherSeq;
    if (!validCoord(w0.lat, w0.lon)) {
      resetWeatherDisplay(w0);
      weatherFetchKey = earlyKey;
      weatherFetch = ensureWeatherCoords(w0, seq).then(function (ready) {
        if (seq !== weatherSeq) return null;
        if (!ready || !validCoord(ready.lat, ready.lon)) {
          els['w-desc'].textContent = 'cuaca belum terambil';
          els['w-detail'].textContent = 'Koordinat ' + w0.label +
            ' belum ketemu. Cari tempat di Pengaturan wilayah, lalu Simpan.';
          return null;
        }
        return loadWeather(true);
      });
      return weatherFetch;
    }
    var key = earlyKey;
    /* Ganti mode/wilayah: kartu dan background langsung mengikuti
       tempat aktif, tidak menunggu fetch sambil menampilkan kota lama. */
    if (!weatherState || !sameWeatherPlace(weatherState, w0)) resetWeatherDisplay(w0);
    weatherFetchKey = key;
    weatherLastFetchAt = Date.now();
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + w0.lat + '&longitude=' + w0.lon +
      '&current=temperature_2m,apparent_temperature,is_day,weather_code,cloud_cover,' +
      'precipitation,rain,showers,snowfall,wind_speed_10m,wind_direction_10m,wind_gusts_10m' +
      '&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset' +
      '&timezone=auto&forecast_days=2';
    weatherFetch = timeoutFetch(url, 9000).then(function (r) {
      if (!r.ok) throw new Error('Open-Meteo HTTP ' + r.status);
      return r.json();
    }).then(function (j) {
      if (!j || !j.current) throw new Error('Open-Meteo kosong');
      var daily = j.daily || {};
      var dayIdx = 0;
      var today = String(j.current.time || '').slice(0, 10);
      if (Array.isArray(daily.time)) {
        var found = daily.time.indexOf(today);
        if (found >= 0) dayIdx = found;
      }
      var at = function (arr, i) { return Array.isArray(arr) ? arr[i] : null; };
      var w = normalizeWeather({
        temp: j.current.temperature_2m, feels: j.current.apparent_temperature,
        code: j.current.weather_code, isDay: j.current.is_day,
        cloud: j.current.cloud_cover, precip: j.current.precipitation,
        rain: j.current.rain, showers: j.current.showers, snowfall: j.current.snowfall,
        wind: j.current.wind_speed_10m, windDir: j.current.wind_direction_10m,
        gust: j.current.wind_gusts_10m,
        max: at(daily.temperature_2m_max, dayIdx), min: at(daily.temperature_2m_min, dayIdx),
        sunrise: wallMinutes(at(daily.sunrise, dayIdx)),
        sunset: wallMinutes(at(daily.sunset, dayIdx)),
        nextSunrise: wallMinutes(at(daily.sunrise, dayIdx + 1)),
        tz: j.timezone, currentTime: j.current.time,
        lat: w0.lat, lon: w0.lon, place: w0.label, at: new Date().toISOString()
      }, w0);
      /* Hasil generasi lama dibuang seluruhnya: tidak ditampilkan dan
         tidak menimpa cache cuaca mode/wilayah yang baru. */
      if (seq !== weatherSeq || !sameWeatherPlace(activeWeather(), w0)) return null;
      try { localStorage.setItem(WEATHER_KEY, JSON.stringify(w)); } catch (e) {}
      showWeather(w, 'live');
      return w;
    }).catch(function () {
      if (seq !== weatherSeq || !sameWeatherPlace(activeWeather(), w0)) return null;
      try {
        var cached = normalizeWeather(
          JSON.parse(lsGet(WEATHER_KEY, OLD_KEYS.weather) || 'null'), w0);
        /* Cache hanya sah untuk tempat yang sama persis. Radius lama
           0,5 derajat terlalu longgar: kota tetangga bisa menyamar. */
        if (cached && sameWeatherPlace(cached, w0) &&
            placeNameKey(cached.place) === placeNameKey(w0.label)) {
          showWeather(cached, 'cache');
          return cached;
        }
      } catch (e) {}
      resetWeatherDisplay(w0);
      els['w-desc'].textContent = 'cuaca belum terambil';
      els['w-detail'].textContent = 'Periksa koneksi, lalu muat ulang. Sumber: Open-Meteo';
      return null;
    }).then(function (w) {
      if (seq === weatherSeq) weatherFetch = null;
      return w;
    });
    return weatherFetch;
  }

  /* Palet langit per fase + kondisi: warna berubah nyata, bukan teal
     yang sama terus. [atas, tengah, bawah, pijar, awan] RGB. */
  var SKY_PALETTES = {
    dayClear:    { top: [35, 116, 166], mid: [20, 82, 112],  bottom: [6, 32, 48],   glow: [255, 216, 145], cloud: [255, 255, 255] },
    dayPartly:   { top: [43, 104, 142], mid: [25, 74, 99],   bottom: [7, 34, 50],   glow: [255, 224, 170], cloud: [240, 247, 250] },
    dayOvercast: { top: [74, 96, 110],  mid: [52, 74, 88],   bottom: [18, 38, 50],  glow: [205, 218, 226], cloud: [196, 208, 216] },
    dayRain:     { top: [48, 70, 88],   mid: [34, 56, 72],   bottom: [10, 28, 42],  glow: [170, 196, 214], cloud: [158, 176, 190] },
    daySnow:     { top: [104, 132, 154], mid: [76, 104, 126], bottom: [28, 52, 70],  glow: [235, 244, 250], cloud: [242, 247, 250] },
    dayFog:      { top: [104, 112, 118], mid: [82, 94, 100],  bottom: [34, 48, 54],  glow: [226, 230, 228], cloud: [214, 220, 220] },
    dayThunder:  { top: [38, 44, 72],   mid: [30, 40, 64],   bottom: [8, 16, 32],   glow: [190, 200, 255], cloud: [112, 124, 152] },
    dawn:        { top: [42, 52, 96],   mid: [96, 74, 96],   bottom: [24, 28, 48],  glow: [255, 176, 120], cloud: [232, 204, 198] },
    dusk:        { top: [36, 38, 84],   mid: [104, 62, 82],  bottom: [18, 20, 42],  glow: [255, 154, 96],  cloud: [226, 188, 188] },
    nightClear:  { top: [8, 24, 52],    mid: [6, 20, 40],    bottom: [2, 8, 18],    glow: [168, 200, 240], cloud: [150, 172, 200] },
    nightCloudy: { top: [22, 34, 48],   mid: [16, 28, 40],   bottom: [4, 12, 22],   glow: [150, 176, 204], cloud: [104, 122, 140] },
    nightRain:   { top: [20, 34, 50],   mid: [14, 28, 42],   bottom: [3, 10, 20],   glow: [150, 190, 220], cloud: [96, 116, 136] },
    nightSnow:   { top: [42, 60, 80],   mid: [32, 48, 66],   bottom: [10, 22, 36],  glow: [220, 236, 248], cloud: [196, 212, 226] },
    nightFog:    { top: [52, 60, 66],   mid: [40, 48, 54],   bottom: [14, 22, 28],  glow: [210, 218, 218], cloud: [168, 178, 180] },
    nightThunder:{ top: [18, 22, 48],   mid: [14, 20, 42],   bottom: [3, 6, 18],    glow: [180, 192, 255], cloud: [88, 100, 132] }
  };
  function targetSkyPalette(phase, kind) {
    if (phase === 'dawn') return SKY_PALETTES.dawn;
    if (phase === 'dusk') return SKY_PALETTES.dusk;
    if (phase === 'night') {
      if (kind === 'thunder') return SKY_PALETTES.nightThunder;
      if (kind === 'rain' || kind === 'drizzle') return SKY_PALETTES.nightRain;
      if (kind === 'snow') return SKY_PALETTES.nightSnow;
      if (kind === 'fog') return SKY_PALETTES.nightFog;
      if (kind === 'overcast' || kind === 'partly') return SKY_PALETTES.nightCloudy;
      return SKY_PALETTES.nightClear;
    }
    if (kind === 'thunder') return SKY_PALETTES.dayThunder;
    if (kind === 'rain' || kind === 'drizzle') return SKY_PALETTES.dayRain;
    if (kind === 'snow') return SKY_PALETTES.daySnow;
    if (kind === 'fog') return SKY_PALETTES.dayFog;
    if (kind === 'overcast') return SKY_PALETTES.dayOvercast;
    if (kind === 'partly') return SKY_PALETTES.dayPartly;
    return SKY_PALETTES.dayClear;
  }
  function clonePalette(p) {
    var out = {};
    Object.keys(p).forEach(function (k) { out[k] = p[k].slice(); });
    return out;
  }
  function rgba(c, a) {
    return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' +
      Math.round(c[2]) + ',' + a + ')';
  }
  function initSkyParticles() {
    var rnd = function (seed) {
      var x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    var make = function (n, base) {
      var arr = [];
      for (var i = 0; i < n; i++) {
        arr.push({ x: rnd(base + i * 3 + 1), y: rnd(base + i * 3 + 2),
          s: 0.45 + rnd(base + i * 3 + 3) * 0.9,
          p: rnd(base + i * 7 + 4) * Math.PI * 2 });
      }
      return arr;
    };
    skyParticles = {
      stars: make(120, 11), clouds: make(20, 101),
      rain: make(170, 211), snow: make(150, 307), fog: make(8, 401)
    };
  }
  function sunMoonProgress(w, mins, phase) {
    var sunrise = w && w.sunrise != null ? w.sunrise : 390;
    var sunset = w && w.sunset != null ? w.sunset : 1090;
    if (phase === 'day' || phase === 'dawn' || phase === 'dusk') {
      if (mins >= sunrise - 50 && mins <= sunset + 50) {
        return clamp((mins - sunrise) / Math.max(60, sunset - sunrise), 0, 1);
      }
    }
    var nextSunrise = (w && w.nextSunrise != null ? w.nextSunrise : sunrise) + 1440;
    if (mins > sunset) return clamp((mins - sunset) / Math.max(60, nextSunrise - sunset), 0, 1);
    var prevSunset = sunset - 1440;
    return clamp((mins + 1440 - prevSunset) / Math.max(60, sunrise + 1440 - prevSunset), 0, 1);
  }
  function drawSkyFrame(nowMs, snap) {
    var c = document.getElementById('sky');
    if (!c) return;
    /* Kanvas CSS diperpanjang melewati tepi atas/bawah viewport
       terbesar (100lvh + 288px). Bitmap mengikuti kotak CSS itu,
       sedangkan gambar langit memakai tinggi viewport visual dan
       digeser 96px, jadi strip yang terbuka saat toolbar Chrome
       menyusut atau overscroll tetap tertutup gradasi langit,
       bukan putih bawaan browser. */
    var vv = window.visualViewport;
    var viewW = Math.max(window.innerWidth || 360,
      vv ? vv.width : 0, document.documentElement.clientWidth || 0);
    var H = Math.max(window.innerHeight || 640,
      vv ? vv.height : 0, document.documentElement.clientHeight || 0);
    var W = Math.ceil(Math.max(viewW, c.clientWidth || 0));
    var canvasH = Math.ceil(Math.max(H, c.clientHeight || 0));
    var offsetY = clamp(Math.round((canvasH - H) / 3), 0, 120);
    var dpr = Math.min(1.5, window.devicePixelRatio || 1);
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(canvasH * dpr)) {
      c.width = Math.round(W * dpr); c.height = Math.round(canvasH * dpr);
    }
    var x = c.getContext('2d');
    if (!x) return;
    x.setTransform(dpr, 0, 0, dpr, 0, offsetY * dpr);
    if (!skyParticles) initSkyParticles();
    var w = weatherState;
    var cond = weatherCondition(w);
    var mins = weatherWallMinutes(w);
    var phase = skyPhase(w, mins);
    var target = targetSkyPalette(phase, cond.kind);
    if (!skyPalette || snap || reducedMotion) skyPalette = clonePalette(target);
    else {
      Object.keys(target).forEach(function (k) {
        for (var i = 0; i < 3; i++) {
          skyPalette[k][i] += (target[k][i] - skyPalette[k][i]) * 0.045;
        }
      });
    }
    var pal = skyPalette;
    var t = reducedMotion ? 0 : nowMs / 1000;
    var cloudCover = w ? w.cloud : 45;
    var wind = w ? w.wind : 8;
    var gust = w ? w.gust : wind;
    var windRad = ((w ? w.windDir : 270) * Math.PI) / 180;
    /* Arah angin meteorologi = dari mana; gerakan awan/hujan sebaliknya. */
    var windX = -Math.sin(windRad), windY = Math.cos(windRad);
    var windSpeed = clamp((wind + gust) / 2 / 90, 0.04, 0.55);

    var g = x.createLinearGradient(0, -offsetY, 0, canvasH - offsetY);
    g.addColorStop(0, rgba(pal.top, 1));
    g.addColorStop(0.52, rgba(pal.mid, 1));
    g.addColorStop(1, rgba(pal.bottom, 1));
    x.fillStyle = g;
    x.fillRect(0, -offsetY, W, canvasH);

    var progress = sunMoonProgress(w, mins, phase);
    var sx = W * (0.10 + 0.80 * progress);
    var sy = H * (0.36 - 0.24 * Math.sin(Math.PI * progress));
    var horizon = x.createRadialGradient(sx, H * 0.72, 0, sx, H * 0.72, W * 0.85);
    var horizonAlpha = phase === 'dawn' || phase === 'dusk' ? 0.42
      : phase === 'day' ? 0.16 : 0.08;
    horizon.addColorStop(0, rgba(pal.glow, horizonAlpha));
    horizon.addColorStop(1, rgba(pal.glow, 0));
    x.fillStyle = horizon;
    x.fillRect(0, -offsetY, W, canvasH);

    /* Bintang hanya malam yang cukup cerah. */
    var starAlpha = phase === 'night'
      ? clamp((72 - cloudCover) / 72, 0, 1) * (cond.kind === 'clear' ? 1 : 0.45)
      : phase === 'dawn' || phase === 'dusk' ? clamp((55 - cloudCover) / 55, 0, 1) * 0.35 : 0;
    if (starAlpha > 0.02) {
      skyParticles.stars.forEach(function (st) {
        var tw = 0.55 + 0.45 * Math.sin(t * 1.4 + st.p);
        x.fillStyle = 'rgba(255,255,255,' + (starAlpha * tw * 0.85).toFixed(3) + ')';
        var r = st.s * 1.25;
        x.beginPath();
        x.arc(st.x * W, st.y * H * 0.68, r, 0, 7);
        x.fill();
      });
    }

    /* Matahari/bulan mengikuti sunrise/sunset dan jam; awan tebal
       meredupkannya, tidak menghilangkannya sama sekali. */
    var bodyAlpha = clamp(1 - cloudCover / 135, 0.22, 1);
    var glow = x.createRadialGradient(sx, sy, 0, sx, sy, W * 0.52);
    glow.addColorStop(0, rgba(pal.glow, (phase === 'night' ? 0.20 : 0.36) * bodyAlpha));
    glow.addColorStop(1, rgba(pal.glow, 0));
    x.fillStyle = glow;
    x.fillRect(0, -offsetY, W, canvasH);
    if (phase === 'night') {
      x.fillStyle = 'rgba(243,236,216,' + (0.94 * bodyAlpha).toFixed(3) + ')';
      x.beginPath(); x.arc(sx, sy, 16, 0, 7); x.fill();
      /* Fase bulan perkiraan dari siklus sinodis 29,53 hari. */
      var age = ((Date.now() / 86400000) % 29.53 + 29.53) % 29.53;
      var phaseFrac = age / 29.53;
      var shadowOff = Math.cos(phaseFrac * Math.PI * 2) * 13;
      x.fillStyle = rgba(pal.top, 0.96 * bodyAlpha);
      x.beginPath(); x.arc(sx + shadowOff, sy - 3, 14, 0, 7); x.fill();
    } else {
      var sunR = phase === 'dawn' || phase === 'dusk' ? 19 : 15;
      x.fillStyle = rgba(pal.glow, 0.30 * bodyAlpha);
      x.beginPath(); x.arc(sx, sy, sunR * 2.3, 0, 7); x.fill();
      x.fillStyle = 'rgba(255,232,178,' + (0.96 * bodyAlpha).toFixed(3) + ')';
      x.beginPath(); x.arc(sx, sy, sunR, 0, 7); x.fill();
    }

    /* Awan bergerak sesuai tutupan awan dan angin. */
    var cloudCount = Math.round(clamp(2 + cloudCover / 100 * 17, 2, 19));
    if (cond.kind === 'clear' && cloudCover < 18) cloudCount = Math.min(cloudCount, 4);
    var cloudAlpha = phase === 'night' ? 0.20 : cond.kind === 'overcast' ? 0.34 : 0.27;
    for (var ci = 0; ci < cloudCount; ci++) {
      var cl = skyParticles.clouds[ci];
      var drift = (cl.x + t * windSpeed * 0.012 * cl.s * (windX || 0.25)) % 1.35;
      if (drift < 0) drift += 1.35;
      var cx = (drift - 0.17) * W;
      var cy = (0.04 + cl.y * 0.42 + Math.sin(t * 0.05 + cl.p) * 0.006) * H;
      var cw = (74 + cl.s * 118) * (0.75 + cloudCover / 220);
      var ch = cw * 0.30;
      for (var puff = 0; puff < 5; puff++) {
        var px = cx + (puff - 2) * cw * 0.20;
        var py = cy + Math.sin(cl.p + puff * 1.7) * ch * 0.20;
        var pr = cw * (0.24 + ((puff * 37) % 10) / 55);
        var cg = x.createRadialGradient(px, py, 0, px, py, pr);
        cg.addColorStop(0, rgba(pal.cloud, cloudAlpha));
        cg.addColorStop(1, rgba(pal.cloud, 0));
        x.fillStyle = cg;
        x.save();
        x.translate(px, py);
        x.scale(1, 0.52);
        x.beginPath(); x.arc(0, 0, pr, 0, 7); x.fill();
        x.restore();
      }
    }

    /* Kabut berlapis bergerak pelan. */
    if (cond.kind === 'fog') {
      skyParticles.fog.forEach(function (fg, i) {
        var fy = H * (0.16 + i * 0.105) + Math.sin(t * 0.12 + fg.p) * 5;
        var fx = ((fg.x + t * 0.004 * (windX || 0.3)) % 1.3 - 0.15) * W;
        var fgGrad = x.createRadialGradient(fx, fy, 0, fx, fy, W * 0.72);
        fgGrad.addColorStop(0, rgba(pal.cloud, 0.20 * cond.intensity));
        fgGrad.addColorStop(1, rgba(pal.cloud, 0));
        x.fillStyle = fgGrad;
        x.save();
        x.translate(fx, fy);
        x.scale(1, 0.16);
        x.beginPath(); x.arc(0, 0, W * 0.72, 0, 7); x.fill();
        x.restore();
      });
    }

    /* Hujan garis miring sesuai angin; salju melayang. */
    if (cond.kind === 'rain' || cond.kind === 'drizzle' || cond.kind === 'thunder') {
      var rainCount = Math.round(42 + cond.intensity * 118);
      var slant = clamp(windX * (4 + wind * 0.28), -16, 16);
      x.strokeStyle = 'rgba(214,232,246,' + (cond.kind === 'drizzle' ? 0.34 : 0.48) + ')';
      x.lineWidth = 1.15;
      x.lineCap = 'round';
      x.beginPath();
      for (var ri = 0; ri < rainCount; ri++) {
        var rp = skyParticles.rain[ri];
        var speed = 0.55 + rp.s * 0.55;
        var ry = ((rp.y + t * speed * (0.55 + cond.intensity * 0.55)) % 1.08 - 0.04) * H;
        var rx = ((rp.x + t * windX * windSpeed * 0.05) % 1.08 - 0.04) * W;
        var len = (cond.kind === 'drizzle' ? 8 : 13) + rp.s * 9;
        x.moveTo(rx, ry);
        x.lineTo(rx + slant, ry + len);
      }
      x.stroke();
    }
    if (cond.kind === 'snow') {
      var snowCount = Math.round(48 + cond.intensity * 92);
      for (var si = 0; si < snowCount; si++) {
        var sp = skyParticles.snow[si];
        var fall = 0.035 + sp.s * 0.045;
        var syy = ((sp.y + t * fall) % 1.06 - 0.03) * H;
        var sxx = ((sp.x + Math.sin(t * (0.7 + sp.s) + sp.p) * 0.012 +
          t * windX * windSpeed * 0.018) % 1.06 - 0.03) * W;
        x.fillStyle = 'rgba(255,255,255,' + (0.52 + sp.s * 0.34).toFixed(3) + ')';
        x.beginPath();
        x.arc(sxx, syy, 1.1 + sp.s * 1.9, 0, 7);
        x.fill();
      }
    }

    /* Badai petir: kilat samar berkala, bukan strobo. */
    if (cond.kind === 'thunder' && !reducedMotion) {
      var cycle = Math.floor(t / 4.2);
      var frac = (t % 4.2) / 4.2;
      var seed = Math.abs(Math.sin(cycle * 91.7)) ;
      if (seed > 0.38 && frac < 0.045) {
        x.fillStyle = 'rgba(214,224,255,' + (0.16 * (1 - frac / 0.045)).toFixed(3) + ')';
        x.fillRect(0, -offsetY, W, canvasH);
        var bx = W * (0.22 + seed * 0.56), by = H * 0.10;
        x.strokeStyle = 'rgba(235,240,255,0.62)';
        x.lineWidth = 2;
        x.beginPath();
        x.moveTo(bx, by);
        x.lineTo(bx - 13, by + 42);
        x.lineTo(bx + 3, by + 42);
        x.lineTo(bx - 17, by + 92);
        x.stroke();
      }
    }

    /* Vignette halus agar tepi tetap elegan dan teks kontras. */
    var vig = x.createLinearGradient(0, H * 0.55, 0, H);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.24)');
    x.fillStyle = vig;
    x.fillRect(0, -offsetY, W, canvasH);
    document.documentElement.setAttribute('data-sky-phase', phase);
    document.documentElement.setAttribute('data-sky-condition', cond.kind);
  }
  function skyLoop(ts) {
    skyRaf = 0;
    if (document.hidden || reducedMotion) return;
    if (ts - skyLastFrame >= 33) {
      skyLastFrame = ts;
      drawSkyFrame(ts, false);
    }
    skyRaf = requestAnimationFrame(skyLoop);
  }
  function startSky() {
    drawSkyFrame(performance.now(), false);
    if (document.hidden || reducedMotion || skyRaf) return;
    skyRaf = requestAnimationFrame(skyLoop);
  }
  function stopSky() {
    if (skyRaf) cancelAnimationFrame(skyRaf);
    skyRaf = 0;
  }
  function drawSky() { startSky(); }

  /* ---------- Render ---------- */
  function fmtTime(iso) {
    if (!iso) return 'waktu tidak diketahui';
    var p = activeProfile();
    var d = new Date(iso), now = new Date();
    var diff = Math.round((now - d) / 60000);
    var jam = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: p.tz });
    var tgl = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: p.tz });
    var suffix = p.tzLabel ? ' ' + p.tzLabel : '';
    if (diff >= 0 && diff < 60) return diff <= 1 ? 'baru saja · ' + jam + suffix : diff + ' menit lalu · ' + jam + suffix;
    if (diff >= 60 && diff < 1440) return Math.floor(diff / 60) + ' jam lalu · ' + jam + suffix;
    return tgl + ' · ' + jam + suffix;
  }
  function isToday(iso) {
    if (!iso) return false;
    var tz = activeProfile().tz;
    var f = function (d) { return d.toLocaleDateString('en-CA', { timeZone: tz }); };
    return f(new Date(iso)) === f(new Date());
  }
  function filtered() {
    return state.items.filter(function (it) {
      /* Berita nasional tidak terikat tab wilayah: tampil di Semua dan
         tetap tampil saat tab wilayah tertentu dipilih, berlabel nasional. */
      return (state.region === 'semua' || it.national || it.region === state.region) &&
             (state.cat === 'semua' || it.cat === state.cat);
    });
  }
  function cardTitle(it) {
    return it.titleId || (CAT_LABEL[it.cat] + ' · ' + itemRegionLabel(it));
  }
  function cardHtml(it, idx) {
    var lang = it.lang || activeProfile().lang;
    return '<article class="card' + (it.cat === 'darurat' ? ' is-alert' : '') + '" data-idx="' + idx + '" tabindex="0" role="button" ' +
      'aria-label="Baca terjemahan: ' + esc(cardTitle(it)) + '">' +
      '<div class="card-top"><span class="tag region">' + esc(itemRegionLabel(it)) + (isToday(it.date) ? ' · hari ini' : '') + '</span>' +
      '<span class="tag' + (it.cat === 'darurat' ? ' alert' : it.cat === 'keselamatan' ? ' danger' : it.cat === 'visa' ? ' visa' : it.cat === 'pmi' ? ' pmi' : '') + '">' + esc(CAT_LABEL[it.cat]) + '</span></div>' +
      '<h2 class="card-title">' + esc(cardTitle(it)) + '</h2>' +
      '<p class="original" lang="' + esc(lang) + '">' + esc(it.titleKo) + '</p>' +
      '<p class="summary card-summary">' + esc(it.titleId ? keywordSummary(it)
        : 'Judul di atas adalah ringkasan kata kunci, bukan terjemahan kalimat penuh.') + '</p>' +
      '<div class="meta"><span>' + esc(it.source) + ' · ' +
      (it.provider === 'naver' ? 'Naver' : 'Google') + '</span><span>' + esc(fmtTime(it.date)) + '</span>' +
      '<span class="card-trans">' + esc(it.transNote || 'Menerjemahkan judul…') + '</span></div>' +
      '<div class="actions"><button type="button" class="read-btn" data-read="' + idx + '">Baca di sini</button>' +
      '<a class="secondary" href="' + esc(safeUrl(it.link)) + '" target="_blank" rel="noopener noreferrer">Berita asli</a>' +
      '</div>' +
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
    var row = els['compact-list'] &&
      els['compact-list'].querySelector('[data-compact-idx="' + idx + '"] .compact-title');
    if (row) row.textContent = cardTitle(it);
    if (idx === 0) pushWidgetData();
  }
  /* Daftar ringkas semua berita di bawah carousel: 100 kartu geser
     satu-satu melelahkan (vonis Wahyu v3.7). Carousel Apple tetap,
     daftar vertikal ini untuk memindai dan melompat cepat; ketuk
     baris membuka lembar baca yang sama. */
  function compactRowHtml(it, idx, pos) {
    return '<button type="button" class="compact-row" data-compact-idx="' + idx + '">' +
      '<span class="compact-num">' + (pos + 1) + '</span>' +
      '<span class="compact-main"><span class="compact-title">' + esc(cardTitle(it)) + '</span>' +
      '<span class="compact-meta">' + esc(CAT_LABEL[it.cat]) + ' · ' +
      esc(itemRegionLabel(it)) + ' · ' + esc(fmtTime(it.date)) + ' · ' +
      esc(it.source) + '</span></span></button>';
  }
  function renderCompact(items) {
    var box = els['compact-list'];
    if (!box) return;
    if (els['compact-count']) {
      els['compact-count'].textContent = items.length
        ? items.length + ' berita · ketuk untuk membaca' : '';
    }
    box.innerHTML = items.map(function (it, pos) {
      return compactRowHtml(it, state.items.indexOf(it), pos);
    }).join('');
  }
  /* Jumlah per filter adalah total berita pada dimensi itu sendiri,
     tidak berubah mengikuti filter lain. Dulu hitungan silang membuat
     wilayah Semua tampil 4 sedangkan kategori Semua tampil 100 saat
     Siaga aktif, membingungkan. Sekarang Semua di kedua baris sama
     (total berita), Siaga menunjukkan total peringatan, dan status
     di bawah panel menunjukkan hasil irisan yang sedang tampil. */
  /* Label pil pendek satu baris (v3.9): nama lengkap tetap di
     aria-label, label terlihat tidak patah di tengah kata. */
  var CAT_SHORT = { semua: 'Semua', darurat: 'Siaga', keselamatan: 'Aman',
    lokal: 'Lokal', cuaca: 'Cuaca', acara: 'Acara', jalan: 'Jalan',
    sipil: 'Sipil', visa: 'E-9', pmi: 'PMI' };
  function renderFilterCounts() {
    document.querySelectorAll('[data-region]').forEach(function (b) {
      var id = b.getAttribute('data-region');
      var n = id === 'semua' ? state.items.length : state.items.filter(function (it) {
        return it.national || it.region === id;
      }).length;
      var c = b.querySelector('.filter-count');
      if (c) c.textContent = state.items.length ? String(n) : '';
      b.setAttribute('aria-label', (id === 'semua' ? 'Semua wilayah' : regionLabel(id) + ' hari ini') +
        (state.items.length ? ', ' + n + ' berita' : ''));
    });
    document.querySelectorAll('[data-cat]').forEach(function (b) {
      var id = b.getAttribute('data-cat');
      var n = id === 'semua' ? state.items.length : state.items.filter(function (it) {
        return it.cat === id;
      }).length;
      var c = b.querySelector('.filter-count');
      if (c) c.textContent = state.items.length ? String(n) : '';
    });
  }

  /* ---------- Lembar baca "Intinya" di dalam aplikasi ----------
     Klik berita menampilkan intinya saja: apa, di mana, kapan, sumber, dari
     judul + ringkasan RSS yang diterjemahkan. Bila isi artikel bisa diambil
     lewat proksi yang sama, paragraf awalnya diambil dan diterjemahkan.
     Bila gagal (paywall, login, halaman persetujuan, proksi mati), itu
     dinyatakan apa adanya. Isi tidak pernah dikarang. */
  var readerItem = null;
  /* Ekstrak isi artikel dari HTML media. Media Korea sering tidak
     memakai <p> untuk badan berita: isinya di div khusus CMS
     (#article-view-content-div, .news_txt, .article-body, #dic_area,
     dst.) dengan baris dipisah <br>. Versi lama hanya membaca <p>,
     sehingga artikel seperti inews365 terbaca 2 paragraf footer saja
     dan lembar baca menyatakan isi tidak terambil. Sekarang kandidat
     wadah dikenal dicoba, teksnya dipecah per baris/paragraf, dan
     kandidat dengan isi terbanyak yang menang. */
  var ARTICLE_SELECTORS = [
    '#article-view-content-div', '#articleBodyContents', '#news_body_area',
    '#dic_area', '.newsct_article', '.article-body', '.article_body',
    '.news_txt', '.article_txt', '#article-body', '#articleBody',
    '.article-content', '.news-content', '.article_view', '#newsContent',
    '[itemprop="articleBody"]', '.view_cont', '#newsViewArea',
    '.article_view_content', '#article-view-content', '.news-body',
    '#article_txt', '.txt_area', 'article', 'main'
  ];
  var BOILERPLATE = /cookie|subscribe|sign in|log in|advertisement|copyright|구독|로그인|쿠키|무단전재|재배포|購読|ログイン|등록번호|발행인|편집인|전화\s*[:：]|팩스|기자\s*[:=]|저작권/i;
  function blockParagraphs(node, minLen) {
    var clone = node.cloneNode(true);
    clone.querySelectorAll('script,style,noscript,nav,header,footer,aside,form,iframe,figure,figcaption,table,ul,ol,button')
      .forEach(function (n) { n.remove(); });
    clone.querySelectorAll('br').forEach(function (br) {
      br.replaceWith(document.createTextNode('\n'));
    });
    clone.querySelectorAll('p,div,li').forEach(function (el) {
      el.appendChild(document.createTextNode('\n'));
    });
    var seen = {}, paras = [];
    String(clone.textContent || '').split(/\n+/).forEach(function (line) {
      var t = line.replace(/\s+/g, ' ').trim();
      if (t.length < (minLen || 25) || seen[t] || BOILERPLATE.test(t)) return;
      seen[t] = true; paras.push(t);
    });
    return paras;
  }
  function extractArticle(html, baseUrl) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script,style,noscript,nav,header,footer,aside,form,iframe')
      .forEach(function (n) { n.remove(); });
    var best = [];
    ARTICLE_SELECTORS.forEach(function (sel) {
      doc.querySelectorAll(sel).forEach(function (node) {
        var paras = blockParagraphs(node);
        var total = paras.join(' ').length;
        if (total > best.join(' ').length) best = paras;
      });
    });
    if (best.join(' ').length < 120) {
      /* Artikel pendek berparagraf ringkas: turunkan ambang baris
         sebelum menyerah, lalu coba seluruh badan halaman. */
      ARTICLE_SELECTORS.forEach(function (sel) {
        doc.querySelectorAll(sel).forEach(function (node) {
          var paras = blockParagraphs(node, 12);
          if (paras.join(' ').length > best.join(' ').length) best = paras;
        });
      });
      var bodyParas = blockParagraphs(doc.body || doc.documentElement, 12);
      if (bodyParas.join(' ').length > best.join(' ').length) best = bodyParas;
    }
    var text = best.slice(0, 12).join('\n\n').slice(0, 9000);
    if (text.length < 120) {
      var ogDesc = doc.querySelector('meta[property="og:description"]');
      var desc = ogDesc ? (ogDesc.getAttribute('content') || '').trim() : '';
      if (desc.length > text.length) text = desc;
    }
    var canonical = '';
    var link = doc.querySelector('link[rel="canonical"]');
    var og = doc.querySelector('meta[property="og:url"]');
    if (link && link.getAttribute('href')) canonical = link.getAttribute('href');
    else if (og && og.getAttribute('content')) canonical = og.getAttribute('content');
    if (canonical && baseUrl) {
      try { canonical = new URL(canonical, baseUrl).href; } catch (e) { canonical = ''; }
    }
    if (!canonical || /news\.google\./.test(canonical)) {
      var anchors = doc.querySelectorAll('a[href^="http"]');
      for (var i = 0; i < anchors.length; i++) {
        var href = anchors[i].getAttribute('href') || '';
        if (href && !/google\.|gstatic\.|youtube\./.test(href)) { canonical = href; break; }
      }
    }
    /* Pengalihan JavaScript/meta-refresh media lokal (www -> m.*):
       halaman kecil berisi skrip location.href, bukan isi artikel.
       Kembalikan tujuannya agar diambil ulang, bukan dinyatakan
       gagal (vonis lapangan v3.6 artikel 음성타임즈). */
    var redirect = '';
    if (html.length < 20000) {
      var jm = html.match(/(?:location\.href|location\.replace|window\.location)\s*(?:=|\()\s*['"]([^'"]+)['"]/);
      if (jm) redirect = jm[1];
      if (!redirect) {
        var mm = html.match(/<meta[^>]+http-equiv\s*=\s*['"]?refresh['"]?[^>]+content\s*=\s*['"][^'"]*url=([^'"]+)['"]/i);
        if (mm) redirect = mm[1].trim();
      }
      if (redirect && baseUrl) {
        try { redirect = new URL(redirect, baseUrl).href; } catch (e) { redirect = ''; }
      }
    }
    return { text: text, canonical: canonical, redirect: redirect };
  }
  /* Jalur ambil halaman artikel, urutan dari uji langsung 15 Des 2026
     pada artikel asli (inews365, bzeronews, estimes):
     - APK: native /article (MainActivity, tanpa CORS/proksi).
     - Web: corsproxy.net (isi utuh), cors.tools (utuh), proxy.cors.dev
       (hidup, kadang terpotong), corsproxy.link (terpotong 32 KB,
       cadangan). AllOrigins/Codetabs mati saat diuji, dibuang.
     - r.jina.ai menjawab 403 saat diuji v3.5, hanya cadangan terakhir
       dengan timeout pendek, bukan jalur pertama seperti sebelumnya.
     v3.7 vonis lapangan artikel 음성타임즈 via Google News: judul
     persis tidak terindeks Naver, media itu hanya HTTP + charset
     EUC-KR + pengalihan JS ke m.* untuk UA mobile, sehingga semua
     jalur lama menyerah di "isi belum bisa diambil". Sekarang:
     tautan Google dibuka dekodenya (batchexecute Fbv4je, terbukti
     mengembalikan URL media asli), pencarian Naver memakai variasi
     kueri, pencarian situs media dikenal jadi cadangan, halaman
     didekode menurut charset aslinya (EUC-KR), pengalihan JS/meta
     dan canonical diikuti, dan alasan gagal ditampilkan jujur. */
  function decodeHtmlBuffer(buf, contentType) {
    var bytes = new Uint8Array(buf);
    var charset = '';
    var m = /charset=([\w.-]+)/i.exec(contentType || '');
    if (m) charset = m[1];
    if (!charset) {
      var head = '';
      for (var i = 0; i < Math.min(bytes.length, 4096); i++) {
        head += String.fromCharCode(bytes[i]);
      }
      m = /charset\s*=\s*['"]?([\w.-]+)/i.exec(head);
      if (m) charset = m[1];
    }
    var label = String(charset || 'utf-8').toLowerCase();
    if (label === 'ks_c_5601-1987' || label === 'ksc5601' || label === '5601') label = 'euc-kr';
    if (label === 'windows-949' || label === 'uhc') label = 'euc-kr';
    try { return new TextDecoder(label).decode(bytes); }
    catch (e) { return new TextDecoder('utf-8').decode(bytes); }
  }
  function responseHtmlText(r) {
    return r.arrayBuffer().then(function (buf) {
      return decodeHtmlBuffer(buf, r.headers.get('content-type') || '');
    });
  }
  /* Ambil teks dengan alasan gagal dari badan respons (502 native
     membawa sebabnya), bukan hanya kode HTTP. */
  function fetchTextReason(url, ms, options) {
    return timeoutFetch(url, ms, options).then(responseHtmlText, function (e) {
      throw e;
    });
  }
  function articleAttempts(url) {
    var attempts = [];
    if (IS_APK) {
      attempts.push({ name: 'APK native artikel', run: function () {
        return fetchTextReason('/article?url=' + encodeURIComponent(url), 18000);
      } });
    }
    return attempts.concat([
      { name: 'corsproxy.net', run: function () {
          return fetchTextReason('https://corsproxy.net/?url=' + encodeURIComponent(url), 12000);
        } },
      { name: 'cors.tools', run: function () {
          return fetchTextReason('https://cors.tools/proxy?url=' + encodeURIComponent(url), 12000);
        } },
      { name: 'proxy.cors.dev', run: function () {
          return fetchTextReason('https://proxy.cors.dev/' + url, 12000);
        } },
      { name: 'corsproxy.link', run: function () {
          return fetchTextReason('https://corsproxy.link/?url=' + encodeURIComponent(url), 12000);
        } }
    ]);
  }
  function fetchRawHtml(url) {
    var attempts = articleAttempts(url), errors = [];
    function tryNext(i) {
      if (i >= attempts.length) throw new Error(errors.join('; '));
      return Promise.resolve().then(function () { return attempts[i].run(); })
        .then(function (html) {
          if (!html || html.length < 100) throw new Error('halaman kosong');
          return html;
        }).catch(function (e) {
          errors.push(attempts[i].name + ': ' + (e && e.message ? e.message : e));
          return tryNext(i + 1);
        });
    }
    return tryNext(0);
  }
  function fetchArticleHtml(url, visited) {
    visited = visited || {};
    if (visited[url]) return Promise.reject(new Error('pengalihan berputar'));
    visited[url] = true;
    var attempts = articleAttempts(url), errors = [], follow = '';
    function tryNext(i) {
      if (i >= attempts.length) {
        if (follow && !visited[follow]) {
          return fetchArticleHtml(follow, visited).catch(function (e) {
            throw new Error(errors.join('; ') + '; ikuti ' + follow + ': ' +
              (e && e.message ? e.message : e));
          });
        }
        throw new Error(errors.join('; '));
      }
      return Promise.resolve().then(function () { return attempts[i].run(); })
        .then(function (html) {
          if (!html || html.length < 100) throw new Error('halaman kosong');
          var got = extractArticle(html, url);
          if (got.text.length >= 120) return got;
          var target = got.redirect ||
            (got.canonical && got.canonical !== url &&
             !/news\.google\./.test(got.canonical) ? got.canonical : '');
          if (target && !visited[target]) follow = target;
          throw new Error('isi tidak terurai dari ' + attempts[i].name +
            (target ? ' (pengalihan ke ' + target + ')' : ''));
        }).catch(function (e) {
          errors.push(e && e.message ? e.message : String(e));
          return tryNext(i + 1);
        });
    }
    return tryNext(0);
  }
  function titleTokens(title) {
    return String(title || '').split(/[^0-9a-zA-Z\uac00-\ud7a3\u3040-\u30ff\u4e00-\u9fff]+/)
      .filter(function (w) { return w.length >= 2; });
  }
  function tokenOverlap(a, b) {
    var ta = titleTokens(a), tb = {};
    titleTokens(b).forEach(function (w) { tb[w] = true; });
    if (!ta.length) return 0;
    var hit = 0;
    ta.forEach(function (w) { if (tb[w]) hit++; });
    return hit / ta.length;
  }
  function titleMatches(it, title) {
    return titlesSimilar(titleCore(it.titleKo), titleCore(title)) ||
      tokenOverlap(it.titleKo, title) >= 0.6;
  }
  function naverSearchHtml(query) {
    var url = naverUrl({ query: query, provider: 'naver' });
    var attempts = [];
    if (IS_APK) {
      attempts.push(function () {
        return fetchTextReason('/proxy?url=' + encodeURIComponent(url), 12000);
      });
    }
    attempts = attempts.concat([
      function () {
        return fetchTextReason('https://cors.tools/proxy?url=' + encodeURIComponent(url), 10000);
      },
      function () {
        return fetchTextReason('https://proxy.cors.dev/' + url, 10000);
      }
    ]);
    function tryNext(i) {
      if (i >= attempts.length) throw new Error('pencarian Naver gagal');
      return Promise.resolve().then(attempts[i]).catch(function () {
        return tryNext(i + 1);
      });
    }
    return tryNext(0);
  }
  /* Tautan Google News hanya halaman pengalih tanpa isi. Cari judul
     yang sama di Naver News untuk tautan media langsungnya; judul
     persis sering tidak terindeks, jadi variasi kueri dicoba:
     tanpa tanda baca, kata kunci inti, dan sumber + kata kunci. */
  function findNaverArticleByTitle(it) {
    var tokens = titleTokens(it.titleKo);
    var queries = [it.titleKo, tokens.join(' ')];
    if (tokens.length > 3) queries.push(tokens.slice(-4).join(' '));
    if (it.source) queries.push(it.source + ' ' + tokens.slice(-3).join(' '));
    var seen = {};
    queries = queries.filter(function (q) {
      if (!q || seen[q]) return false; seen[q] = true; return true;
    });
    function tryQuery(i) {
      if (i >= queries.length) throw new Error('judul sama tidak ketemu di Naver');
      return naverSearchHtml(queries[i]).then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var anchors = doc.querySelectorAll('a[data-heatmap-target=".title"]');
        for (var k = 0; k < anchors.length; k++) {
          var href = anchors[k].getAttribute('href') || '';
          var title = (anchors[k].textContent || '').replace(/\s+/g, ' ').trim();
          if (href && titleMatches(it, title)) return href;
        }
        throw new Error('tidak ketemu');
      }).catch(function () { return tryQuery(i + 1); });
    }
    return tryQuery(0);
  }
  /* Pencarian situs media dikenal (CMS NDSoft articleList/articleView,
     charset EUC-KR): cadangan bila judul tidak terindeks Naver dan
     dekode Google gagal. Hanya media yang terbukti polanya. */
  var SOURCE_SITE_SEARCH = {
    '음성타임즈': 'http://www.estimes.co.kr/news/articleList.html?sc_word='
  };
  function findOnSourceSite(it) {
    var searchBase = SOURCE_SITE_SEARCH[it.source];
    if (!searchBase) return Promise.reject(new Error('situs media tidak dikenal'));
    var tokens = titleTokens(it.titleKo)
      .slice().sort(function (a, b) { return b.length - a.length; });
    var queries = [];
    if (tokens.length >= 2) queries.push(tokens[0] + ' ' + tokens[1]);
    queries.push(titleTokens(it.titleKo).slice(-3).join(' '));
    queries.push(it.titleKo);
    function tryQuery(i) {
      if (i >= queries.length) throw new Error('tidak ketemu di situs ' + it.source);
      var url = searchBase + encodeURIComponent(queries[i]);
      return fetchRawHtml(url).then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var anchors = doc.querySelectorAll('a[href*="articleView"]');
        for (var k = 0; k < anchors.length; k++) {
          var href = anchors[k].getAttribute('href') || '';
          var title = (anchors[k].textContent || '').replace(/\s+/g, ' ').trim();
          if (href && title && titleMatches(it, title)) {
            return new URL(href, url).href;
          }
        }
        throw new Error('tidak ketemu');
      }).catch(function () { return tryQuery(i + 1); });
    }
    return tryQuery(0);
  }
  /* Dekode tautan pengalih Google News: halaman pengalih memuat
     token data-n-a-id/ts/sg, POST batchexecute Fbv4je menjawab URL
     media asli (terbukti 15 Des 2026: artikel 음성타임즈 kembali
     sebagai estimes.co.kr articleView idxno persis). Di APK POST
     itu native lewat /googleurl, di web lewat corsproxy.link. */
  function decodeGoogleLink(it) {
    return fetchRawHtml(it.link).then(function (html) {
      var id = /data-n-a-id="([^"]+)"/.exec(html);
      var ts = /data-n-a-ts="([^"]+)"/.exec(html);
      var sg = /data-n-a-sg="([^"]+)"/.exec(html);
      if (!id || !ts || !sg) throw new Error('token Google tidak ada di halaman pengalih');
      if (IS_APK) {
        return fetchTextReason('/googleurl?id=' + encodeURIComponent(id[1]) +
          '&ts=' + encodeURIComponent(ts[1]) +
          '&sg=' + encodeURIComponent(sg[1]), 15000);
      }
      var inner = ['garturlreq',
        [['X', 'X', ['X', 'X'], null, null, 1, 1, 'US:en', null, 1,
          null, null, null, null, null, 0, 1],
         'X', 'X', 1, [1, 1, 1], 1, 1, null, 0, 0, null, 0],
        id[1], Number(ts[1]), sg[1]];
      var payload = [[['Fbv4je', JSON.stringify(inner), null, 'generic']]];
      var body = 'f.req=' + encodeURIComponent(JSON.stringify(payload));
      return fetchTextReason(
        'https://corsproxy.link/?url=' + encodeURIComponent(
          'https://news.google.com/_/DotsSplashUi/data/batchexecute?rpcids=Fbv4je'),
        15000, { method: 'POST', body: body,
                 headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' } });
    }).then(function (resp) {
      var urls = String(resp || '').replace(/\\u003d/g, '=')
        .replace(/\\\//g, '/').match(/https?:\/\/[^\s"'\\]+/g) || [];
      for (var i = 0; i < urls.length; i++) {
        if (!/news\.google\.|google\.com\/|gstatic\./.test(urls[i])) {
          return urls[i];
        }
      }
      throw new Error('dekode Google tidak memberi URL media');
    });
  }
  function fetchArticleText(it) {
    var url = it.link;
    var isGoogleLink = /news\.google\./.test(url);
    var errors = [];
    function note(label) {
      return function (e) {
        /* Ringkas per jalur agar semua jalur yang dicoba terbaca di
           lembar baca, bukan habis oleh alasan jalur pertama. */
        var why = e && e.message ? String(e.message) : String(e);
        why = why.split('; ')[0];
        if (why.length > 110) why = why.slice(0, 110) + '…';
        var entry = label + ': ' + why;
        if (errors.indexOf(entry) < 0) errors.push(entry);
        throw e;
      };
    }
    function viaDirect(direct, label) {
      return fetchArticleHtml(direct).then(function (got) {
        /* Tautan langsung hanya disimpan bila terbukti memberi isi;
           yang gagal tidak boleh mengunci percobaan berikutnya. */
        it.directLink = direct;
        return got.text;
      }).catch(note(label));
    }
    var chain;
    if (it.directLink) {
      chain = viaDirect(it.directLink, 'tautan langsung');
    } else if (isGoogleLink) {
      chain = decodeGoogleLink(it)
        .then(function (direct) { return viaDirect(direct, 'media asli'); })
        .catch(note('dekode Google'))
        .catch(function () {
          return findNaverArticleByTitle(it)
            .then(function (direct) { return viaDirect(direct, 'media Naver'); })
            .catch(note('pencarian Naver'));
        })
        .catch(function () {
          return findOnSourceSite(it)
            .then(function (direct) { return viaDirect(direct, 'situs media'); })
            .catch(note('situs media'));
        })
        .catch(function () {
          return fetchArticleHtml(url).then(function (got) { return got.text; })
            .catch(note('halaman Google'));
        });
    } else {
      chain = fetchArticleHtml(url).then(function (got) { return got.text; })
        .catch(note('media asli'))
        .catch(function () {
          if ((it.lang || 'ko') !== 'ko') throw new Error('bukan Korea');
          return findNaverArticleByTitle(it)
            .then(function (direct) { return viaDirect(direct, 'media Naver'); })
            .catch(note('pencarian Naver'));
        });
    }
    return chain.catch(function () {
      /* Cadangan terakhir pembaca teks; timeout pendek karena
         r.jina.ai menjawab 403 saat diuji v3.5. */
      var target = it.directLink || url;
      return timeoutFetch('https://r.jina.ai/' + target, 8000)
        .then(function (r) { return r.text(); })
        .then(function (t) {
          var text = cleanMarkdown(t);
          if (text.length < 120) throw new Error('pembaca teks kosong');
          return text;
        }).catch(function (e) {
          var why2 = e && e.message ? String(e.message) : String(e);
          errors.push('pembaca teks: ' + why2.split('; ')[0].slice(0, 110));
          var err = new Error(errors.join(' · ').slice(0, 400));
          err.articleErrors = errors;
          throw err;
        });
    });
  }
  function cleanMarkdown(text) {
    var paras = [], seen = {};
    String(text || '').split(/\n\s*\n/).forEach(function (block) {
      var t = block
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/^(Title|URL Source|Published Time|Markdown Content):.*$/gim, '')
        .replace(/\s+/g, ' ').trim();
      if (t.length < 25 || seen[t]) return;
      if (BOILERPLATE.test(t)) return;
      seen[t] = true; paras.push(t);
    });
    return paras.slice(0, 12).join('\n\n').slice(0, 9000);
  }
  function translateLong(text, lang) {
    /* Semua paragraf diterjemahkan utuh (translateText memecah per
       kalimat bila panjang), dua pekerja paralel agar proksi Papago
       web tidak kewalahan antrean judul, urutan terjaga. Tidak ada
       lagi potongan 500 karakter yang membuat isi kepotong.
       v3.7: satu paragraf yang gagal sesudah dicoba ulang tidak
       membuang seluruh isi yang sudah terambil; paragraf itu tampil
       apa adanya dengan penanda jujur. Hanya bila SEMUA paragraf
       gagal terjemahan dinyatakan gagal. */
    var cache = loadTransCache();
    var parts = text.split(/\n\n+/).filter(Boolean).slice(0, 12);
    var results = new Array(parts.length), nextPart = 0, failedParts = 0;
    function partWorker() {
      if (nextPart >= parts.length) return Promise.resolve();
      var pi = nextPart++;
      return translateText(parts[pi], cache, lang)
        .catch(function () {
          return delay(1200).then(function () {
            return translateText(parts[pi], cache, lang);
          });
        })
        .then(function (out) { results[pi] = out.text; })
        .catch(function () {
          /* Paragraf tanpa huruf Korea (tanggal, angka) memang tidak
             perlu diterjemahkan; tampil apa adanya tanpa penanda. */
          if (!/[\uac00-\ud7a3]/.test(parts[pi])) { results[pi] = parts[pi]; return; }
          failedParts++;
          results[pi] = '[Paragraf ini belum terterjemahkan] ' + parts[pi];
        })
        .then(partWorker);
    }
    var partWorkers = [];
    for (var pw = 0; pw < Math.min(2, parts.length); pw++) partWorkers.push(partWorker());
    return Promise.all(partWorkers).then(function () {
      if (parts.length && failedParts >= parts.length) {
        throw new Error('semua penyedia terjemahan gagal');
      }
      return results.join('\n\n');
    });
  }
  function loadArticleInti(it, force) {
    if (!force && (it.articleState === 'ok' || it.articleState === 'memuat')) {
      return Promise.resolve(it);
    }
    it.articleState = 'memuat';
    if (readerItem === it) fillReader(it);
    return fetchArticleText(it).then(function (text) {
      if (!text || text.length < 120) throw new Error('isi artikel tidak terambil');
      return translateLong(text, it.lang || activeProfile().lang);
    }).then(function (translated) {
      it.articleId = translated; it.articleState = 'ok';
      it.articleError = ''; saveCacheSoon();
      if (readerItem === it) fillReader(it);
      return it;
    }).catch(function (e) {
      it.articleState = 'gagal';
      it.articleError = e && e.message ? String(e.message).slice(0, 400) : '';
      if (readerItem === it) fillReader(it);
      return it;
    });
  }
  /* Tumpukan overlay + history state: tombol/gestur kembali Android dan
     browser menutup lembar baca atau panel pengaturan yang sedang
     terbuka, bukan keluar aplikasi (vonis lapangan v2.x). */
  var overlayStack = [], ignoreNextPop = false;
  /* Gulir diatur aplikasi sendiri: pemulihan gulir bawaan browser
     saat history mundur bisa melawan tombol Home (posisi lama
     dipulihkan sesudah gulir ke atas dimulai). */
  try { history.scrollRestoration = 'manual'; } catch (e) {}
  function pushOverlay(name) {
    if (overlayStack[overlayStack.length - 1] === name) return;
    overlayStack.push(name);
    try { history.pushState({ tsOverlay: name }, '', location.href); } catch (e) {}
  }
  function requestCloseOverlay(name, doClose) {
    var top = overlayStack[overlayStack.length - 1];
    if (top === name) {
      /* Mundur satu entri history; popstate yang benar-benar menutup. */
      ignoreNextPop = false;
      try { history.back(); return; } catch (e) {}
    }
    overlayStack = overlayStack.filter(function (x) { return x !== name; });
    doClose();
  }
  window.addEventListener('popstate', function () {
    if (ignoreNextPop) { ignoreNextPop = false; return; }
    var top = overlayStack.pop();
    if (top === 'reader') hideReader();
    else if (top === 'settings') {
      var panel = els['settings-panel'];
      if (panel) panel.open = false;
    }
  });
  function openReader(idx) {
    var it = state.items[idx];
    if (!it) return;
    readerItem = it;
    fillReader(it);
    els.reader.hidden = false;
    els['reader-backdrop'].hidden = false;
    document.body.classList.add('reader-open');
    updateQuickNav();
    els.reader.scrollTop = 0;
    pushOverlay('reader');
    try { els['reader-close'].focus({ preventScroll: true }); } catch (e) { els['reader-close'].focus(); }
    /* Deskripsi RSS diterjemahkan saat lembar dibuka, bila ada dan beda judul. */
    if (it.descKo && !it.descId && it.descState !== 'memuat') {
      it.descState = 'memuat';
      fillReader(it);
      translateLong(it.descKo.slice(0, 1200), it.lang || activeProfile().lang)
        .then(function (text) { return { text: text }; })
        .then(function (out) {
          it.descId = out.text; it.descState = 'ok'; saveCacheSoon();
          if (readerItem === it) fillReader(it);
        }).catch(function () {
          it.descState = 'gagal';
          if (readerItem === it) fillReader(it);
        });
    }
    loadArticleInti(it);
  }
  function fillReader(it) {
    var lang = it.lang || activeProfile().lang;
    els['reader-tags'].innerHTML =
      '<span class="tag region">' + esc(itemRegionLabel(it)) + (isToday(it.date) ? ' · hari ini' : '') + '</span>' +
      '<span class="tag' + (it.cat === 'darurat' ? ' alert' : it.cat === 'keselamatan' ? ' danger' : it.cat === 'visa' ? ' visa' : it.cat === 'pmi' ? ' pmi' : '') + '">' + esc(CAT_LABEL[it.cat]) + '</span>';
    els['reader-title'].textContent = cardTitle(it);
    /* Judul asli hanya bila beda dari judul Indonesia, sekali saja. */
    var showOriginal = it.titleKo && it.titleKo !== cardTitle(it);
    els['reader-original'].hidden = !showOriginal;
    els['reader-original'].textContent = showOriginal ? it.titleKo : '';
    els['reader-original'].setAttribute('lang', lang);
    /* Meta hanya status terjemahan; sumber dan waktu ada di Intinya,
       tidak diulang dua kali. */
    els['reader-meta'].textContent = it.transNote || 'Menerjemahkan judul…';
    var inti = [
      'Di mana: ' + itemRegionLabel(it) +
        (!it.national && isLocationMode() ? ', ' + settings.location.countryName : ''),
      'Kapan: ' + fmtTime(it.date),
      'Sumber: ' + it.source + ' via ' +
        (it.provider === 'naver' ? 'Naver News' : 'Google News') +
        ' · kategori ' + CAT_LABEL[it.cat]
    ];
    if (it.keywords && it.keywords.length) inti.push('Kata kunci: ' + it.keywords.join(', '));
    els['reader-inti'].innerHTML = inti.map(function (line) {
      return '<li>' + esc(line) + '</li>';
    }).join('');
    els['reader-article'].textContent = it.articleId || '';
    els['reader-article'].hidden = !it.articleId;
    if (els['reader-article-heading']) {
      els['reader-article-heading'].hidden =
        !(it.articleState === 'ok' || it.articleState === 'memuat');
    }
    els['reader-article-status'].textContent =
      it.articleState === 'ok'
        ? 'Isi artikel terperinci, terjemahan Papago per paragraf. Berita asli tetap rujukan utama.'
        : it.articleState === 'memuat'
          ? 'Mengambil isi artikel untuk diringkas intinya…'
          : it.articleState === 'gagal'
            ? 'Isi lengkap belum bisa diambil otomatis' +
              (it.articleError ? ' (' + it.articleError + ')' : '') +
              '. Ketuk tombol di bawah untuk mencoba jalur lain, atau ' +
              'buka berita asli untuk lengkapnya.'
            : '';
    /* Ringkasan RSS hanya bila isi artikel belum/gagal terambil, agar
       tidak mengulang isi terperinci yang sudah tampil. */
    var hasDesc = !!it.descKo && it.articleState !== 'ok' && it.articleState !== 'memuat';
    els['reader-desc-wrap'].hidden = !hasDesc;
    if (hasDesc) {
      els['reader-desc'].textContent = it.descId || '';
      els['reader-desc-original'].textContent = it.descKo;
      els['reader-desc-original'].setAttribute('lang', lang);
      els['reader-desc-status'].textContent = it.descId
        ? 'Ringkasan dari RSS, terjemahan mesin utuh. Isi lengkap ada di berita asli.'
        : it.descState === 'gagal'
          ? 'Ringkasan belum bisa diterjemahkan mesin; teks asli tampil di bawah.'
          : 'Menerjemahkan ringkasan…';
    }
    els['reader-source'].href = safeUrl(it.directLink || it.link);
    /* Tombol Papago utama menerjemahkan ISI LENGKAP di dalam aplikasi
       (bukan judul saja seperti sebelumnya): memicu ambil isi +
       terjemahan Papago per paragraf, lalu gulir ke hasilnya. */
    els['reader-papago'].textContent = it.articleState === 'ok'
      ? 'Isi lengkap sudah diterjemahkan Papago'
      : it.articleState === 'memuat'
        ? 'Mengambil & menerjemahkan isi…'
        : it.articleState === 'gagal'
          ? 'Coba lagi terjemahkan isi lengkap (Papago)'
          : 'Terjemahkan isi lengkap (Papago)';
    els['reader-papago'].disabled = it.articleState === 'memuat';
    if (els['reader-papago-web']) {
      els['reader-papago-web'].href = papagoUrl(
        it.titleKo + (it.descKo ? '\n\n' + it.descKo : ''), lang);
    }
  }
  function updateReader(it) {
    if (readerItem === it && !els.reader.hidden) fillReader(it);
  }
  function hideReader() {
    readerItem = null;
    els.reader.hidden = true;
    els['reader-backdrop'].hidden = true;
    document.body.classList.remove('reader-open');
    updateQuickNav();
  }
  function closeReader() {
    if (els.reader.hidden) return;
    requestCloseOverlay('reader', hideReader);
  }
  function openSettingsPanel() {
    var panel = els['settings-panel'];
    if (!panel) return;
    if (!panel.open) {
      panel.open = true;
      pushOverlay('settings');
    }
    setTimeout(function () {
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }
  function closeSettingsPanel() {
    var panel = els['settings-panel'];
    if (!panel || !panel.open) return;
    requestCloseOverlay('settings', function () { panel.open = false; });
  }

  /* ---------- Home + kembali ke atas (v4.0) ----------
     Pil melayang di atas dock: Home selalu terjangkau termasuk
     saat lembar baca terbuka, Atas muncul sesudah gulir jauh.
     Home menutup lembar baca/pengaturan, mengembalikan filter
     wilayah + kategori ke Semua, lalu gulir halus ke atas. */
  var BACK_TOP_AFTER = 650;
  function updateQuickNav() {
    var btn = els['back-top-btn'];
    if (!btn) return;
    var readerOpen = els.reader && !els.reader.hidden;
    btn.hidden = readerOpen || window.scrollY <= BACK_TOP_AFTER;
  }
  function scrollPageTop() {
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  }
  function forceCloseOverlays() {
    var entries = overlayStack.length;
    overlayStack = [];
    hideReader();
    var panel = els['settings-panel'];
    if (panel && panel.open) panel.open = false;
    if (entries) {
      /* Entri history overlay dibersihkan sekali; popstate-nya
         diabaikan karena overlay sudah ditutup sinkron di atas. */
      ignoreNextPop = true;
      try { history.go(-entries); } catch (e) { ignoreNextPop = false; }
    }
    return entries;
  }
  function goHome() {
    var entries = forceCloseOverlays();
    state.region = 'semua';
    state.cat = 'semua';
    document.querySelectorAll('[data-cat]').forEach(function (x) {
      x.classList.toggle('active', x.getAttribute('data-cat') === 'semua');
    });
    render();
    if (els.list) els.list.scrollLeft = 0;
    updateShelfCounter();
    /* Bila ada entri overlay yang dibersihkan, gulir sesudah
       traversal history selesai agar tidak dilawan pemulihan
       posisi gulir lama. */
    if (entries) setTimeout(scrollPageTop, 90);
    else scrollPageTop();
    updateQuickNav();
  }

  /* ---------- Peringatan darurat ----------
     Yang jujur bisa dilakukan aplikasi web: memantau berita peringatan resmi
     wilayah (재난문자/긴급재난, 緊急速報/警報, dst.), menampilkannya
     menonjol, menerjemahkannya, dan memberi notifikasi browser saat aplikasi
     terbuka bila izin diberikan. Bunyi peringatan yang menembus mode silent
     adalah Cell Broadcast operator/pemerintah; aplikasi web tidak punya
     akses ke jalur itu dan tidak menggantikannya. */
  function alertItems() {
    var cutoff = Date.now() - 72 * 3600 * 1000;
    return state.items.filter(function (it) {
      return (it.cat === 'darurat' || it.isAlert) &&
        (!it.date || new Date(it.date).getTime() >= cutoff);
    }).slice(0, 3);
  }
  function alertKey(it) { return (it.titleKo || '') + '|' + (it.date || ''); }
  function loadAlertSeen() {
    try { return JSON.parse(localStorage.getItem(ALERT_SEEN_KEY) || '[]'); } catch (e) { return []; }
  }
  function notifyNewAlerts() {
    var alerts = alertItems();
    if (!alerts.length) return;
    var seen = loadAlertSeen();
    var fresh = alerts.filter(function (it) { return seen.indexOf(alertKey(it)) < 0; });
    if (!fresh.length) return;
    if ('Notification' in window && Notification.permission === 'granted') {
      fresh.forEach(function (it) {
        try {
          new Notification('Peringatan darurat — ' + regionLabel(it.region), {
            body: it.titleId || it.titleKo, tag: 'teman-saenghwal-' + alertKey(it)
          });
        } catch (e) { /* notifikasi gagal: banner tetap tampil */ }
      });
    }
    /* Tandai sudah ditampilkan hanya bila notifikasi memang terkirim;
       sebelum izin diberikan, peringatan tetap boleh berbunyi nanti. */
    if ('Notification' in window && Notification.permission === 'granted') {
      var merged = seen.concat(fresh.map(alertKey)).slice(-60);
      try { localStorage.setItem(ALERT_SEEN_KEY, JSON.stringify(merged)); } catch (e) {}
    }
  }
  function renderAlerts() {
    var alerts = alertItems();
    var zone = els['alert-zone'];
    if (!alerts.length) { zone.hidden = true; zone.innerHTML = ''; return; }
    zone.hidden = false;
    zone.innerHTML =
      '<h2><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 22 20H2L12 3Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v4M12 17.2v.3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' +
      'Peringatan darurat di sekitar ' + esc(regionLabel('wilayah2')) + '</h2>' +
      '<p class="alert-note">Dari berita peringatan resmi wilayahmu, diterjemahkan mesin. ' +
      'Ini bukan pengganti peringatan seluler pemerintah yang berbunyi walau HP silent — ' +
      'itu Cell Broadcast operator/pemerintah. Ketuk untuk intinya, periksa sumber asli sebelum bertindak.</p>' +
      alerts.map(function (it) {
        var idx = state.items.indexOf(it);
        return '<button type="button" class="alert-item" data-alert-idx="' + idx + '">' +
          '<strong>' + esc(it.titleId || cardTitle(it)) + '</strong>' +
          '<span>' + esc(it.source) + ' · ' + esc(fmtTime(it.date)) + ' · ' + esc(it.titleKo) + '</span></button>';
      }).join('');
    zone.querySelectorAll('[data-alert-idx]').forEach(function (btn) {
      btn.addEventListener('click', function () { openReader(Number(btn.getAttribute('data-alert-idx'))); });
    });
  }
  function updateNotifyBtn() {
    var btn = els['notify-btn'];
    var label = btn.querySelector('span') || btn;
    if (!('Notification' in window)) {
      /* WebView APK dan sebagian browser tidak mendukung Notification:
         tombolnya disembunyikan, bukan tampil besar memakan tempat
         (screenshot lapangan v3.0). Pengaturan wilayah jadi selebar baris. */
      btn.hidden = true;
      btn.disabled = true;
      var row = btn.closest ? btn.closest('.action-row') : null;
      if (row) row.classList.add('single');
    } else if (Notification.permission === 'granted') {
      label.textContent = 'Notifikasi aktif';
    } else if (Notification.permission === 'denied') {
      label.textContent = 'Notifikasi ditolak';
    } else {
      label.textContent = 'Aktifkan notifikasi';
    }
  }

  var REGION_PAGES = ['semua', 'wilayah1', 'wilayah2', 'wilayah3'];
  function syncRegionTabs() {
    document.querySelectorAll('[data-region]').forEach(function (x) {
      x.classList.toggle('active', x.getAttribute('data-region') === state.region);
    });
  }
  function render() {
    syncRegionTabs();
    renderAlerts();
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
    var attemptWhen = state.lastAttemptAt ? fmtTime(state.lastAttemptAt) : 'belum pernah';
    els.status.textContent = state.attempting
      ? 'Mengambil berita terbaru… percobaan terakhir ' + attemptWhen +
        (state.items.length ? ' · ' + items.length + ' berita tampil sementara' : '')
      : state.items.length
      ? items.length + ' berita tampil · ' + regionName + ' · ' +
        activeRegionDescription() + ' · diperbarui ' + when +
        (state.fromCache ? ' · dari cache HP (offline/gagal ambil)'
          : state.staleFeeds ? ' · ' + state.staleFeeds + ' sumber dari cache terakhir'
          : state.cachedFeeds && state.cachedFeeds === FEEDS.length ? ' · dari cache segar'
          : ' · baru diambil')
      : 'Belum ada berita yang tampil · percobaan terakhir ' + attemptWhen +
        (state.lastAttemptFailed ? ' (gagal, coba muat ulang)' : '');
    renderCompact(items);
    renderFilterCounts();
    renderSourceLog();
    renderDiag();
    updateShelfCounter();
    els['net-badge'].textContent = navigator.onLine ? (state.fromCache ? 'Cache lokal' : 'Online') : 'Offline — cache lokal';
    els['net-badge'].className = 'badge meta-pill' + (navigator.onLine ? '' : ' offline');
    pushWidgetData();
  }

  /* Diagnosis hanya untuk kegagalan sungguhan: daftar berita kosong
     total karena feed gagal. Dulu ia tampil juga saat saringan
     kategori kosong padahal 100 berita terambil dan hanya 1/15 feed
     gagal (screenshot v3.7) — kotak merah itu menyesatkan. */
  function renderDiag() {
    var el = els['diag-status'];
    if (!el) return;
    var log = state.feedLog || [];
    var failed = log.filter(function (e) { return !e.ok && !e.stale; });
    var okCount = log.filter(function (e) { return e.ok; }).length;
    var staleCount = log.filter(function (e) { return e.stale; }).length;
    if (state.attempting || state.items.length || !failed.length) {
      el.hidden = true; el.textContent = ''; return;
    }
    var seen = {}, parts = [];
    failed.forEach(function (e) {
      String(e.error || '').split('; ').forEach(function (seg) {
        var m = seg.match(/^(.+?) gagal \((.*)\)$/);
        var name = m ? m[1] : 'jalur';
        if (seen[name] || parts.length >= 2) return;
        seen[name] = true;
        parts.push(name + ': ' + shortErrorText(m ? m[2] : seg, 48));
      });
    });
    el.hidden = false;
    el.textContent = 'Diagnosis v' + APP_VERSION + ' · ' +
      (IS_APK ? 'APK native' : 'Web') + ' · origin ' +
      (location.hostname || 'file') + ' · ' + okCount + ' berhasil · ' +
      staleCount + ' cache · ' + failed.length + '/' + log.length +
      ' feed gagal · ' + state.items.length + ' berita terambil' +
      (parts.length ? ' — ' + parts.join(' · ') : '');
  }
  function renderSourceLog() {
    var log = state.feedLog || [];
    if (!log.length) {
      els['source-status'].textContent = 'Belum ada catatan pengambilan.';
      return;
    }
    var ok = log.filter(function (e) { return e.ok; }).length;
    var stale = log.filter(function (e) { return e.stale; }).length;
    var failed = log.length - ok - stale;
    var summary = 'Sumber: ' + ok + '/' + log.length + ' feed berhasil' +
      (stale ? ' · ' + stale + ' dari cache terakhir' : '') +
      (failed ? ' · ' + failed + ' gagal' : '') + '.';
    var detail = log.map(function (e) {
      return e.label + ': ' + (e.ok
        ? 'berhasil lewat ' + e.via + ' (' + e.count + ' berita)'
        : e.stale
          ? 'gagal diambil, memakai cache terakhir (' + e.count + ' berita)'
          : 'gagal — ' + shortErrorText(e.error || 'tidak diketahui', 100));
    }).join('\n');
    els['source-status'].innerHTML =
      '<p class="feed-summary">' + esc(summary) + '</p>' +
      '<details class="feed-detail"><summary>Detail pengambilan</summary>' +
      '<p>' + esc(detail) + '</p></details>';
  }
  function cacheSignature() { return activeRegionSignature(); }
  function saveCache(signature) {
    var sig = signature || activeRegionSignature();
    /* Jangan pernah menyimpan berita wilayah lama dengan tanda
       tangan wilayah baru (keracunan cache akar bug v4.0). */
    if (sig !== activeRegionSignature()) return;
    if (state.newsSignature && state.newsSignature !== sig) return;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        items: state.items, updatedAt: state.updatedAt,
        lastAttemptAt: state.lastAttemptAt, signature: sig,
        activeRegion: activeRegionDescription()
      }));
      localStorage.removeItem(OLD_FEED_CACHE_KEY);
    } catch (e) { /* abaikan */ }
  }
  function loadCache() {
    try {
      localStorage.removeItem(OLD_FEED_CACHE_KEY);
      var c = JSON.parse(lsGet(CACHE_KEY, OLD_KEYS.cache) || 'null');
      if (c && Array.isArray(c.items) && c.items.length) {
        /* Hanya tanda tangan sama persis. Cache Eumseong tidak tampil
           sebagai Ansan walau sama-sama Korea, dan tidak tampil
           sebagai Jepang. Layar kosong jujur lebih baik daripada
           berita wilayah lama menyamar wilayah aktif. */
        if (!c.signature || c.signature !== cacheSignature()) {
          try { localStorage.removeItem(CACHE_KEY); } catch (e) {}
          return false;
        }
        var oldRegion = { daeso: 'wilayah1', eumseong: 'wilayah2', geumwang: 'wilayah3' };
        c.items.forEach(function (it) {
          if (oldRegion[it.region]) it.region = oldRegion[it.region];
          if (!it.lang) it.lang = activeProfile().lang;
          if (it.cat === 'darurat') it.isAlert = true;
          if ((it.cat === 'visa' || it.cat === 'pmi') && !it.regionLabel) {
            it.national = true; it.region = 'nasional';
            it.regionLabel = it.lang === 'id' ? 'Indonesia–Korea' : 'Korea · nasional';
          }
          if (!it.articleState) it.articleState = it.articleId ? 'ok' : 'belum';
          if (it.lang !== 'id' && !/Papago/.test(it.transNote || '')) {
            it.titleId = null; it.transState = 'menunggu';
            it.transNote = 'Menerjemahkan judul…';
            it.descId = null; it.descState = it.descKo ? 'belum' : it.descState;
            it.articleId = null; it.articleState = 'belum';
          }
          if (it.titleId) it.titleId = fixTranslationTerms(it.titleId, it.titleKo);
          it.descKo = cleanDesc(it.descKo, it.titleKo, it.source);
          if (!it.descKo) { it.descId = null; it.descState = 'belum'; }
          else if (!it.descState) it.descState = it.descId ? 'ok' : 'belum';
        });
        state.items = c.items.filter(function (it) {
          return !it.national ||
            isNationalRelevant(it.cat, (it.titleKo || '') + ' ' + (it.descKo || ''));
        });
        state.updatedAt = c.updatedAt; state.fromCache = true;
        state.newsSignature = c.signature;
        state.activeRegion = activeRegionDescription();
        if (c.lastAttemptAt && !state.lastAttemptAt) state.lastAttemptAt = c.lastAttemptAt;
        return true;
      }
    } catch (e) {}
    return false;
  }

  var refreshing = false;
  var refreshingSignature = null;
  function refresh(force) {
    var signature = activeRegionSignature();
    if (refreshing && refreshingSignature === signature && !force) {
      loadWeather(false);
      els['net-badge'].textContent = 'Memuat ulang…';
      els.status.textContent = 'Pengambilan berita ' + activeRegionDescription() + ' sedang berjalan…';
      return Promise.resolve();
    }
    /* Wilayah/mode berubah saat fetch lama berjalan: jangan menunggu
       fetch lama. Generasi baru dimulai sekarang, hasil lama dibuang.
       Ini akar berita tetap Eumseong sesudah manual Ansan/GPS Jepang. */
    var seq = ++newsSeq;
    refreshing = true;
    refreshingSignature = signature;
    state.attempting = true;
    state.lastAttemptAt = new Date().toISOString();
    state.lastAttemptFailed = false;
    state.newsSignature = signature;
    state.activeRegion = activeRegionDescription();
    if (state.items.length && state.newsSignature !== signature) state.items = [];
    FEEDS = buildFeeds();
    state.staleFeeds = 0; state.cachedFeeds = 0;
    els.refresh.classList.add('spinning');
    els.refresh.disabled = true;
    els.refresh.setAttribute('aria-busy', 'true');
    if (els['dock-refresh']) {
      els['dock-refresh'].classList.add('spinning');
      els['dock-refresh'].disabled = true;
    }
    els['net-badge'].textContent = 'Memuat ulang…';
    els.status.textContent = 'Mengambil berita ' + state.activeRegion + '…';
    state.feedLog = [];
    loadWeather(!!force);
    var gotPartial = false;
    function isCurrent() {
      return seq === newsSeq && signature === activeRegionSignature();
    }
    return fetchAllFeeds(!!force, function (groups) {
      if (!isCurrent()) return;
      var partial = dedupe([].concat.apply([], groups));
      if (partial.length) {
        gotPartial = true;
        state.items = partial;
        state.newsSignature = signature;
        state.fromCache = false;
        render();
      }
    }, seq).then(function (groups) {
      if (!isCurrent()) return null;
      var all = dedupe([].concat.apply([], groups));
      if (!all.length) {
        state.lastAttemptFailed = true;
        if (!loadCache()) {
          state.items = []; state.fromCache = false; state.newsSignature = signature;
        }
        saveCache(signature);
        render();
        return translateItems(state.items, seq);
      }
      state.items = all;
      state.newsSignature = signature;
      state.fromCache = state.cachedFeeds === FEEDS.length;
      state.updatedAt = new Date().toISOString();
      render();
      notifyNewAlerts();
      translateItems(state.items, seq).then(function () {
        if (!isCurrent()) return;
        saveCache(signature); render(); notifyNewAlerts();
      });
      return null;
    }).catch(function () {
      if (!isCurrent()) return;
      state.lastAttemptFailed = true;
      if (gotPartial && state.items.length) { /* parsial tetap tampil */ }
      else if (!loadCache()) { state.items = []; state.newsSignature = signature; }
      saveCache(signature);
      render();
    }).then(function () {
      if (!isCurrent()) return;
      refreshing = false;
      refreshingSignature = null;
      state.attempting = false;
      els.refresh.classList.remove('spinning');
      els.refresh.disabled = false;
      els.refresh.removeAttribute('aria-busy');
      if (els['dock-refresh']) {
        els['dock-refresh'].classList.remove('spinning');
        els['dock-refresh'].disabled = false;
      }
      render();
    });
  }

  function tickClock() {
    var p = activeProfile(), now = new Date();
    els.clock.textContent = now.toLocaleTimeString('id-ID',
      { hour: '2-digit', minute: '2-digit', timeZone: p.tz }) + (p.tzLabel ? ' ' + p.tzLabel : '');
    els.today.textContent = now.toLocaleDateString('id-ID',
      { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: p.tz });
  }


  /* ---------- Mode lokasi: GPS + reverse geocoding tanpa kunci ----------
     BigDataCloud free client API (tanpa kunci, CORS terbuka) dipanggil dua
     kali: bahasa Inggris untuk label yang terbaca, lalu bahasa setempat
     untuk nama kueri berita. Cadangan: Nominatim OpenStreetMap, pemakaian
     ringan satu kali per ketukan tombol, sesuai kebijakan wajar mereka.
     Koordinat hanya dipakai di HP ini untuk wilayah, berita, dan cuaca. */
  function bigDataCloud(lat, lon, lang) {
    var url = 'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + lat +
      '&longitude=' + lon + '&localityLanguage=' + encodeURIComponent(lang);
    return timeoutFetch(url, 9000).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.countryCode) throw new Error('bigdatacloud kosong');
      return {
        locality: cleanText(j.locality, 60), city: cleanText(j.city, 60),
        subdivision: cleanText(j.principalSubdivision, 60),
        countryName: cleanText(j.countryName, 60),
        countryCode: cleanText(j.countryCode, 2).toUpperCase()
      };
    });
  }
  function nominatim(lat, lon, lang) {
    var url = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=12&lat=' + lat +
      '&lon=' + lon + '&accept-language=' + encodeURIComponent(lang);
    return timeoutFetch(url, 9000).then(function (r) { return r.json(); }).then(function (j) {
      var a = (j && j.address) || {};
      if (!a.country_code) throw new Error('nominatim kosong');
      return {
        locality: cleanText(a.suburb || a.borough || a.city_district || a.neighbourhood || a.village || a.town, 60),
        city: cleanText(a.city || a.town || a.county || a.municipality, 60),
        subdivision: cleanText(a.state || a.province || a.region, 60),
        countryName: cleanText(a.country, 60),
        countryCode: cleanText(a.country_code, 2).toUpperCase()
      };
    });
  }
  function reversePair(lat, lon, lang) {
    return bigDataCloud(lat, lon, lang).catch(function () { return nominatim(lat, lon, lang); });
  }
  function buildLocation(lat, lon, en, local) {
    /* Kandidat wilayah dari spesifik ke luas, didedupe menurut nama lokal:
       Ansan -> 단원구/안산시/경기도, Seoul -> 중구/서울특별시/대한민국,
       Tokyo -> 千代田区/東京都/日本. */
    var pairs = [
      [en.locality, local.locality], [en.city, local.city],
      [en.subdivision, local.subdivision], [en.countryName, local.countryName]
    ].filter(function (p) { return p[0] && p[1]; });
    var seen = {}, uniq = [];
    pairs.forEach(function (p) {
      if (seen[p[1]]) return;
      seen[p[1]] = true; uniq.push(p);
    });
    if (!uniq.length) return null;
    /* Bangkok: locality/kota/provinsi sama, negara beda. Wilayahnya
       Bangkok/Bangkok/Thailand, bukan Bangkok/Thailand/Thailand. */
    if (uniq.length === 2) uniq.splice(1, 0, uniq[0]);
    while (uniq.length < 3) uniq.push(uniq[uniq.length - 1]);
    return sanitizeLocation({
      label: uniq[0][0], localName: uniq[0][1],
      parentLabel: uniq[1][0], parentLocal: uniq[1][1],
      areaLabel: uniq[2][0], areaLocal: uniq[2][1],
      countryCode: en.countryCode, countryName: en.countryName,
      lat: lat, lon: lon, at: new Date().toISOString()
    });
  }
  function reverseGeocode(lat, lon) {
    return reversePair(lat, lon, 'en').then(function (en) {
      var lang = profileFor(en.countryCode).lang;
      if (lang === 'en' || lang === 'id') {
        return reversePair(lat, lon, lang === 'id' ? 'id' : 'en')
          .then(function (local) { return buildLocation(lat, lon, en, local); });
      }
      return reversePair(lat, lon, lang).then(function (local) {
        return buildLocation(lat, lon, en, local);
      });
    });
  }
  function clearNewsForModeSwitch() {
    /* Berita wilayah lama langsung hilang dari layar; fetch lama
       yang masih berjalan dibuang lewat generasi newsSeq di refresh. */
    state.items = []; state.updatedAt = null; state.fromCache = false;
    state.feedLog = []; state.staleFeeds = 0; state.cachedFeeds = 0;
    state.newsSignature = activeRegionSignature();
    state.activeRegion = activeRegionDescription();
    state.region = 'semua';
    document.querySelectorAll('[data-region]').forEach(function (x) {
      x.classList.toggle('active', x.getAttribute('data-region') === 'semua');
    });
    try {
      localStorage.removeItem(CACHE_KEY);
      localStorage.removeItem(OLD_FEED_CACHE_KEY);
    } catch (e) {}
    render();
  }
  function distanceKm(lat1, lon1, lat2, lon2) {
    var rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  var locationCheckBusy = false;
  function checkLocationMoved() {
    if (!isLocationMode() || locationCheckBusy || !('geolocation' in navigator)) {
      return Promise.resolve(false);
    }
    locationCheckBusy = true;
    return new Promise(function (resolve) {
      navigator.geolocation.getCurrentPosition(function (pos) {
        var lat = pos.coords.latitude, lon = pos.coords.longitude;
        var old = settings.location;
        if (distanceKm(old.lat, old.lon, lat, lon) < 10) {
          locationCheckBusy = false; resolve(false); return;
        }
        reverseGeocode(lat, lon).then(function (loc) {
          locationCheckBusy = false;
          if (!loc) { resolve(false); return; }
          var before = activeRegionSignature();
          settings.location = loc; settings.mode = 'lokasi'; saveSettings();
          if (activeRegionSignature() === before) { resolve(false); return; }
          resetWeatherDisplay(activeWeather());
          clearNewsForModeSwitch();
          applySettingsToUi(); tickClock(); refresh(true);
          resolve(true);
        }).catch(function () { locationCheckBusy = false; resolve(false); });
      }, function () { locationCheckBusy = false; resolve(false); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    });
  }
  function useMyLocation() {
    var btn = els['locate-btn'];
    if (!('geolocation' in navigator)) {
      els['location-status'].textContent =
        'GPS tidak tersedia di browser ini. Wilayah manual tetap bisa dipakai.';
      return Promise.resolve(false);
    }
    btn.disabled = true;
    els['location-status'].textContent = 'Mencari lokasimu… izinkan akses lokasi bila browser bertanya.';
    return new Promise(function (resolve) {
      navigator.geolocation.getCurrentPosition(function (pos) {
        var lat = pos.coords.latitude, lon = pos.coords.longitude;
        els['location-status'].textContent = 'Lokasi ketemu, mengenali kota dan negaranya…';
        reverseGeocode(lat, lon).then(function (loc) {
          btn.disabled = false;
          if (!loc) throw new Error('wilayah tidak dikenali');
          settings.location = loc;
          settings.mode = 'lokasi';
          saveSettings();
          resetWeatherDisplay(activeWeather());
          clearNewsForModeSwitch();
          if (els['app-version']) els['app-version'].textContent = 'Teman Saenghwal v' + APP_VERSION;
          if (els['version-pill']) els['version-pill'].textContent =
            'v' + APP_VERSION + (IS_APK ? ' · APK' : ' · Web');
  applySettingsToUi();
          tickClock();
          refresh(true);
          resolve(true);
        }).catch(function () {
          btn.disabled = false;
          els['location-status'].textContent =
            'GPS ketemu, tetapi nama wilayahnya gagal dikenali (layanan reverse geocoding tidak menjawab). ' +
            'Mode tidak diganti; coba lagi atau pakai wilayah manual.';
          resolve(false);
        });
      }, function (err) {
        btn.disabled = false;
        els['location-status'].textContent =
          err && err.code === 1
            ? 'Izin lokasi ditolak. Aktifkan izin lokasi untuk situs ini di pengaturan browser, atau pakai wilayah manual.'
            : 'Lokasi tidak ketemu (GPS lemah atau waktu habis). Coba di luar ruangan, atau pakai wilayah manual.';
        resolve(false);
      }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    });
  }
  function useManualMode() {
    settings.mode = 'manual';
    saveSettings();
    resetWeatherDisplay(activeWeather());
    clearNewsForModeSwitch();
    applySettingsToUi();
    tickClock();
    refresh(true);
  }

  /* Pilihan pencarian cuaca hanya pending sampai Simpan ditekan.
     Dulu pilihan itu langsung mengubah settings.weather global,
     sehingga cuaca bisa nyangkut kota hasil pencarian (Ansan)
     padahal wilayah manual tetap Daeso dan belum disimpan. */
  var pendingWeatherSelection = null;

  /* ---------- Pengaturan wilayah: UI dan geocoding ---------- */
  function applySettingsToUi() {
    var regions = activeRegions(), p = activeProfile();
    /* Penanda versi terlihat di hero, bukan hanya kaki halaman:
       vonis lapangan harus membuktikan APK/web versi berapa yang jalan. */
    if (els['version-pill']) els['version-pill'].textContent =
      'v' + APP_VERSION + (IS_APK ? ' · APK' : ' · Web');
    if (els['app-version']) els['app-version'].textContent =
      'Teman Saenghwal v' + APP_VERSION;
    /* Judul wilayah mengikuti lokasi aktif, bukan tulisan tetap:
       mode lokasi = kota GPS, mode manual = wilayah pertama. */
    var placeLabel = regions[0].label;
    var parentLabel = regions[1].label;
    var areaLabel = isLocationMode() ? settings.location.countryName : '';
    els.eyebrow.textContent = [placeLabel, parentLabel, areaLabel]
      .filter(function (v, i, a) { return v && a.indexOf(v) === i; })
      .join(' · ').toUpperCase();
    if (els['place-title']) els['place-title'].textContent = placeLabel + ' hari ini';
    document.title = 'Teman Saenghwal — ' + placeLabel + ' hari ini';
    els['hero-sub'].textContent = isLocationMode()
      ? 'Berita sekitar ' + settings.location.label + ', ' + settings.location.countryName +
        ', diterjemahkan dari ' + p.langLabel + '.'
      : 'Berita sekitar ' + regions[0].label + ', diterjemahkan dari ' + p.langLabel + '.';
    state.activeRegion = activeRegionDescription();
    if (els['active-region-status']) {
      els['active-region-status'].textContent =
        'Berita mengikuti: ' + state.activeRegion;
    }
    els['locate-btn'].classList.toggle('active', isLocationMode());
    els['manual-btn'].classList.toggle('active', !isLocationMode());
    if (els['dock-locate']) els['dock-locate'].classList.toggle('active', isLocationMode());
    els['location-status'].textContent = isLocationMode()
      ? 'Mengikuti lokasimu: ' + settings.location.label + ' · ' + settings.location.parentLabel +
        ' · ' + settings.location.countryName + ' (' + settings.location.localName + '). ' +
        'Ketuk lagi untuk memperbarui posisi.'
      : 'Mode manual: ' + settings.regions.map(function (r) { return r.label; }).join(', ') +
        ' (' + settings.regions.map(function (r) { return r.ko; }).join(' · ') + '). ' +
        'Berita, tab, dan cuaca mengikuti wilayah manual ini.';
    updateNotifyBtn();
    document.querySelectorAll('[data-region]').forEach(function (b) {
      var id = b.getAttribute('data-region');
      if (id === 'semua') return;
      /* Label pil pendek satu baris (v3.9), nama lengkap di
         aria-label/title agar tidak patah di tengah kata. */
      var label = b.querySelector('.filter-label');
      if (label) label.textContent = regionShortLabel(regionLabel(id));
      b.setAttribute('aria-label', regionLabel(id) + ' hari ini');
      b.setAttribute('title', regionLabel(id) + ' hari ini');
    });
    document.querySelectorAll('[data-cat]').forEach(function (b) {
      var cat = b.getAttribute('data-cat');
      var label = b.querySelector('.filter-label');
      var short = CAT_SHORT[cat];
      if (label && short) label.textContent = short;
      if (cat === 'visa' || cat === 'pmi') b.hidden = !koreaNationalRelevant();
    });
    if (!koreaNationalRelevant() && (state.cat === 'visa' || state.cat === 'pmi')) {
      state.cat = 'semua';
      document.querySelectorAll('[data-cat]').forEach(function (x) {
        x.classList.toggle('active', x.getAttribute('data-cat') === 'semua');
      });
    }
    var activePlace = activeWeather();
    if (!weatherState || !sameWeatherPlace(weatherState, activePlace)) {
      resetWeatherDisplay(activePlace);
    }
    var shownWeather = pendingWeatherSelection || settings.weather;
    els['weather-current'].textContent = validCoord(shownWeather.lat, shownWeather.lon)
      ? 'Koordinat cuaca wilayah pertama: ' + shownWeather.label +
        ' (' + shownWeather.lat + ', ' + shownWeather.lon + ')' +
        (pendingWeatherSelection ? ' — belum disimpan.' : '.')
      : 'Koordinat cuaca wilayah pertama ' + settings.regions[0].label +
        ' belum ketemu; akan dicari otomatis saat cuaca dimuat.';
    var formRegions = pendingWeatherSelection && pendingWeatherSelection.regions
      ? pendingWeatherSelection.regions : settings.regions;
    formRegions.forEach(function (r, i) {
      els['r' + (i + 1) + '-label'].value = r.label;
      els['r' + (i + 1) + '-ko'].value = r.ko;
    });
    els['weather-lat'].value = validCoord(shownWeather.lat, shownWeather.lon) ? shownWeather.lat : '';
    els['weather-lon'].value = validCoord(shownWeather.lat, shownWeather.lon) ? shownWeather.lon : '';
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
  function regionsFromPlace(place, query) {
    var cc = cleanText(place.country_code, 2).toUpperCase() || 'KR';
    var label = /^[A-Za-z][A-Za-z .'-]*$/.test(query || '') ? query : place.name;
    var parent = place.admin1 || place.admin2 || place.name;
    var countryLocal = cc === 'KR' ? '대한민국' : cc === 'JP' ? '日本' :
      (place.country || cc);
    var countryLabel = cc === 'KR' ? 'Korea Selatan' : cc === 'JP' ? 'Jepang' :
      (place.country || cc);
    return {
      countryCode: cc,
      regions: [
        { id: 'wilayah1', label: cleanText(label, 60), ko: cleanText(place.name, 60) },
        { id: 'wilayah2', label: cleanText(parent, 60), ko: cleanText(parent, 60) },
        { id: 'wilayah3', label: countryLabel, ko: countryLocal, broad: true }
      ]
    };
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
          var cc = cleanText(place.country_code, 2).toUpperCase() || 'KR';
          function finishSelection(derived, weatherLabel) {
            pendingWeatherSelection = { label: weatherLabel || place.name,
              lat: place.latitude, lon: place.longitude,
              regions: derived.regions, countryCode: derived.countryCode };
            applySettingsToUi();
            els['settings-status'].textContent = 'Wilayah manual dipilih: ' +
              derived.regions.map(function (r) { return r.label; }).join(', ') +
              ' (' + derived.regions.map(function (r) { return r.ko; }).join(' · ') +
              '). Tekan Simpan agar berita, tab, dan cuaca mengikuti wilayah ini; sebelum disimpan wilayah aktif tidak berubah.';
          }
          if (cc === 'KR') {
            finishSelection(regionsFromPlace(place, q), place.name);
          } else {
            /* Nama hasil geocoding Korea untuk Tokyo/Bangkok adalah
               transliterasi Korea, tidak cocok jadi kueri edisi
               Jepang/Thai. Ambil nama lokal sebenarnya dari koordinat
               lewat reverse geocoding yang sama dengan mode GPS. */
            els['settings-status'].textContent =
              'Mengenali nama lokal ' + placeName(place) + '…';
            reverseGeocode(place.latitude, place.longitude).then(function (loc) {
              if (!loc) throw new Error('wilayah tidak dikenali');
              finishSelection({ countryCode: loc.countryCode, regions: [
                { id: 'wilayah1', label: loc.label, ko: loc.localName },
                { id: 'wilayah2', label: loc.parentLabel, ko: loc.parentLocal },
                { id: 'wilayah3', label: loc.areaLabel, ko: loc.areaLocal, broad: true }
              ] }, loc.localName);
            }).catch(function () {
              finishSelection(regionsFromPlace(place, q), place.name);
            });
          }
        });
      });
    }).catch(function () {
      els['settings-status'].textContent = 'Pencarian tempat gagal (jaringan/layanan). Isi koordinat manual di bawah, lalu Simpan.';
    });
  }
  function readSettingsForm() {
    var regions = settings.regions.map(function (r, i) {
      var out = { id: r.id,
        label: cleanText(els['r' + (i + 1) + '-label'].value) || r.label,
        ko: cleanText(els['r' + (i + 1) + '-ko'].value) || r.ko };
      var pendingRegion = pendingWeatherSelection && pendingWeatherSelection.regions
        ? pendingWeatherSelection.regions[i] : null;
      if ((pendingRegion && pendingRegion.broad &&
           out.ko === pendingRegion.ko) ||
          /^(대한민국|日本|Korea Selatan|Jepang)$/.test(out.ko)) out.broad = true;
      return out;
    });
    var lat = Number(els['weather-lat'].value), lon = Number(els['weather-lon'].value);
    var weather;
    if (pendingWeatherSelection && validCoord(lat, lon) &&
        Math.abs(lat - pendingWeatherSelection.lat) < 0.000001 &&
        Math.abs(lon - pendingWeatherSelection.lon) < 0.000001) {
      /* Pencarian tempat eksplisit: koordinat + label cuaca wilayah
         pertama berubah, terikat ke wilayah pertama pada form. */
      weather = weatherForRegion(regions[0], pendingWeatherSelection.label, lat, lon);
    } else if (validCoord(lat, lon) &&
        (!validCoord(settings.weather.lat, settings.weather.lon) ||
         Math.abs(lat - settings.weather.lat) > 0.000001 ||
         Math.abs(lon - settings.weather.lon) > 0.000001 ||
         !weatherMatchesRegion(settings.weather, regions[0]))) {
      weather = weatherForRegion(regions[0], regions[0].label, lat, lon);
    } else if (weatherMatchesRegion(settings.weather, regions[0])) {
      weather = weatherForRegion(regions[0], settings.weather.label,
        settings.weather.lat, settings.weather.lon);
    } else {
      weather = defaultWeatherForRegion(regions[0]);
    }
    /* Menyimpan wilayah manual mengaktifkan mode manual; lokasi GPS
       tersimpan tidak dihapus, tinggal ketuk Ikuti lokasiku lagi. */
    return sanitizeSettings({ regions: regions, weather: weather,
      manualCountryCode: pendingWeatherSelection && pendingWeatherSelection.countryCode
        ? pendingWeatherSelection.countryCode : settings.manualCountryCode,
      mode: 'manual', location: settings.location });
  }
  function finalizeSaveSettings(next) {
    settings = next;
    pendingWeatherSelection = null;
    saveSettings();
    resetWeatherDisplay(activeWeather());
    applySettingsToUi();
    clearNewsForModeSwitch();
    els['settings-status'].textContent = 'Pengaturan tersimpan. Berita mengikuti: ' +
      activeRegionDescription() + '. Cuaca mengikuti ' + settings.weather.label + '.';
    refresh(true);
  }
  function saveSettingsFromForm() {
    var next = readSettingsForm();
    var r = next.regions;
    var staleDefaults = !pendingWeatherSelection &&
      placeNameKey(r[0].label) !== 'daeso' && placeNameKey(r[0].ko) !== '대소' &&
      placeNameKey(r[1].ko) === '음성' && placeNameKey(r[2].ko) === '금왕';
    if (!staleDefaults) { finalizeSaveSettings(next); return; }
    /* Pengguna mengganti wilayah pertama menjadi Ansan tetapi induk/
       tetangga masih bawaan Eumseong/Geumwang: induk basi itu yang
       membuat berita tetap Eumseong. Cari induk sebenarnya dari
       wilayah pertama, lalu simpan sebagai satu wilayah manual utuh. */
    els['settings-status'].textContent =
      'Mencari wilayah induk ' + r[0].label + ' agar berita tidak nyangkut Eumseong…';
    geocode(r[0].ko).then(function (results) {
      if (!results.length && r[0].label !== r[0].ko) return geocode(r[0].label);
      return results;
    }).then(function (results) {
      if (results && results.length) {
        var place = results[0];
        var derived = regionsFromPlace(place, r[0].label);
        next.regions = derived.regions;
        next.manualCountryCode = derived.countryCode;
        if (!validCoord(next.weather.lat, next.weather.lon) ||
            (Math.abs(next.weather.lat - 36.9678) < 0.000001 &&
             Math.abs(next.weather.lon - 127.5428) < 0.000001)) {
          next.weather = weatherForRegion(next.regions[0], place.name,
            place.latitude, place.longitude);
        } else {
          next.weather = weatherForRegion(next.regions[0], next.weather.label,
            next.weather.lat, next.weather.lon);
        }
      } else {
        next.regions = [r[0],
          { id: 'wilayah2', label: r[0].label, ko: r[0].ko },
          { id: 'wilayah3', label: 'Korea Selatan', ko: '대한민국', broad: true }];
        next.manualCountryCode = 'KR';
        if (Math.abs(next.weather.lat - 36.9678) < 0.000001 &&
            Math.abs(next.weather.lon - 127.5428) < 0.000001) {
          next.weather = defaultWeatherForRegion(next.regions[0]);
        }
      }
      finalizeSaveSettings(sanitizeSettings(next));
    }).catch(function () {
      next.regions = [r[0],
        { id: 'wilayah2', label: r[0].label, ko: r[0].ko },
        { id: 'wilayah3', label: 'Korea Selatan', ko: '대한민국', broad: true }];
      next.manualCountryCode = 'KR';
      finalizeSaveSettings(sanitizeSettings(next));
    });
  }
  function resetSettings() {
    settings = sanitizeSettings(null);
    pendingWeatherSelection = null;
    saveSettings();
    resetWeatherDisplay(activeWeather());
    applySettingsToUi();
    clearNewsForModeSwitch();
    els['settings-status'].textContent =
      'Kembali ke wilayah bawaan Daeso, Eumseong, Geumwang; berita dan cuaca mengikuti Daeso.';
    refresh(true);
  }

  /* ---------- Navigasi bodi Kawan E9 + carousel Apple ----------
     Wilayah dan kategori dipilih lewat tab-pill/chip pil (ketuk), bukan
     geser halaman. Kartu berita adalah carousel horizontal apple-shelf:
     geser menyamping dengan snap rapi, tombol sebelum/berikutnya dan
     penghitung kartu seperti showcase Kawan E9. */
  function setRegion(id) {
    if (REGION_PAGES.indexOf(id) < 0) return;
    state.region = id;
    render();
    els.list.scrollLeft = 0;
    updateShelfCounter();
  }
  document.querySelectorAll('[data-region]').forEach(function (b) {
    b.addEventListener('click', function () {
      setRegion(b.getAttribute('data-region'));
    });
  });
  document.querySelectorAll('[data-cat]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.cat = b.getAttribute('data-cat');
      document.querySelectorAll('[data-cat]').forEach(function (x) { x.classList.toggle('active', x === b); });
      render();
      els.list.scrollLeft = 0;
      updateShelfCounter();
    });
  });
  function shelfCards() {
    return Array.prototype.slice.call(els.list.querySelectorAll('.card'));
  }
  function shelfIndex() {
    var cards = shelfCards();
    if (!cards.length) return 0;
    var center = els.list.scrollLeft + els.list.clientWidth / 2;
    var best = 0, bestDist = Infinity;
    cards.forEach(function (card, i) {
      var cardCenter = card.offsetLeft + card.offsetWidth / 2;
      var dist = Math.abs(cardCenter - center);
      if (dist < bestDist) { bestDist = dist; best = i; }
    });
    return best;
  }
  function updateShelfCounter() {
    var cards = shelfCards();
    if (els['shelf-counter']) {
      els['shelf-counter'].textContent = cards.length
        ? (shelfIndex() + 1) + ' / ' + cards.length : '';
    }
    if (els['shelf-prev']) els['shelf-prev'].disabled = !cards.length || shelfIndex() <= 0;
    if (els['shelf-next']) {
      els['shelf-next'].disabled = !cards.length || shelfIndex() >= cards.length - 1;
    }
  }
  function scrollShelf(dir) {
    var cards = shelfCards();
    if (!cards.length) return;
    var idx = Math.min(cards.length - 1, Math.max(0, shelfIndex() + dir));
    var card = cards[idx];
    els.list.scrollTo({
      left: card.offsetLeft - (els.list.clientWidth - card.offsetWidth) / 2,
      behavior: 'smooth'
    });
    setTimeout(updateShelfCounter, 380);
  }
  var shelfScrollTimer = null;
  els.list.addEventListener('scroll', function () {
    if (shelfScrollTimer) return;
    shelfScrollTimer = setTimeout(function () {
      shelfScrollTimer = null;
      updateShelfCounter();
    }, 90);
  }, { passive: true });
  if (els['shelf-prev']) els['shelf-prev'].addEventListener('click', function () { scrollShelf(-1); });
  if (els['shelf-next']) els['shelf-next'].addEventListener('click', function () { scrollShelf(1); });
  /* Klik sesudah menggeser carousel ditahan agar kartu tidak terbuka
     tanpa sengaja; geseran itu sendiri adalah scroll native shelf. */
  var shelfDrag = null, shelfSuppressClick = false;
  els.list.addEventListener('pointerdown', function (e) {
    shelfDrag = { x: e.clientX, y: e.clientY };
  }, { passive: true });
  els.list.addEventListener('pointerup', function (e) {
    if (!shelfDrag) return;
    var dx = Math.abs(e.clientX - shelfDrag.x), dy = Math.abs(e.clientY - shelfDrag.y);
    shelfDrag = null;
    if (dx > 12 && dx > dy) {
      shelfSuppressClick = true;
      setTimeout(function () { shelfSuppressClick = false; }, 300);
    }
  }, { passive: true });
  els['settings-open-btn'].addEventListener('click', openSettingsPanel);
  if (els['dock-settings']) els['dock-settings'].addEventListener('click', openSettingsPanel);
  if (els['dock-refresh']) els['dock-refresh'].addEventListener('click', function () { refresh(true); });
  if (els['dock-locate']) els['dock-locate'].addEventListener('click', useMyLocation);
  if (els['home-btn']) els['home-btn'].addEventListener('click', goHome);
  if (els['back-top-btn']) els['back-top-btn'].addEventListener('click', function () {
    scrollPageTop();
    /* Tombol ini menyembunyi sesudah sampai atas; fokus dipindah
       ke Home agar tidak hilang ke body. */
    if (els['home-btn']) {
      try { els['home-btn'].focus({ preventScroll: true }); }
      catch (e) { els['home-btn'].focus(); }
    }
  });
  var quickNavTicking = false;
  window.addEventListener('scroll', function () {
    if (quickNavTicking) return;
    quickNavTicking = true;
    requestAnimationFrame(function () {
      quickNavTicking = false;
      updateQuickNav();
    });
  }, { passive: true });
  /* Panel pengaturan yang dibuka/ditutup manual lewat summary ikut
     tumpukan history, agar tombol kembali menutupnya, bukan keluar. */
  if (els['settings-panel']) {
    els['settings-panel'].addEventListener('toggle', function () {
      var panel = els['settings-panel'];
      if (panel.open) pushOverlay('settings');
      else if (overlayStack[overlayStack.length - 1] === 'settings') {
        /* Ditutup manual: mundur satu entri agar history tetap sinkron. */
        overlayStack.pop();
        ignoreNextPop = true;
        try { history.back(); } catch (e) { ignoreNextPop = false; }
      }
    });
  }
  els.refresh.addEventListener('click', function () { refresh(true); });
  /* Klik kartu atau tombol Baca membuka lembar baca di dalam aplikasi.
     Tautan Berita asli / Papago tetap jalan sebagai tautan. */
  els.list.addEventListener('click', function (e) {
    if (shelfSuppressClick) return;
    if (e.target.closest('a')) return;
    var card = e.target.closest('[data-idx]');
    if (card) openReader(Number(card.getAttribute('data-idx')));
  });
  if (els['compact-list']) els['compact-list'].addEventListener('click', function (e) {
    var row = e.target.closest ? e.target.closest('[data-compact-idx]') : null;
    if (row) openReader(Number(row.getAttribute('data-compact-idx')));
  });
  els.list.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var card = e.target.closest ? e.target.closest('[data-idx]') : null;
    if (card && e.target === card) { e.preventDefault(); openReader(Number(card.getAttribute('data-idx'))); }
  });
  els['reader-close'].addEventListener('click', closeReader);
  if (els['reader-papago']) els['reader-papago'].addEventListener('click', function () {
    if (!readerItem) return;
    var it = readerItem;
    loadArticleInti(it, it.articleState === 'gagal').then(function () {
      if (readerItem === it && it.articleState === 'ok') {
        var h = els['reader-article-heading'];
        if (h) h.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });
  els['reader-backdrop'].addEventListener('click', closeReader);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !els.reader.hidden) closeReader();
  });
  els['weather-search-btn'].addEventListener('click', searchWeatherPlace);
  els['settings-save'].addEventListener('click', saveSettingsFromForm);
  els['settings-reset'].addEventListener('click', resetSettings);
  els['locate-btn'].addEventListener('click', useMyLocation);
  els['manual-btn'].addEventListener('click', useManualMode);
  els['notify-btn'].addEventListener('click', function () {
    if (!('Notification' in window)) { updateNotifyBtn(); return; }
    if (Notification.permission === 'granted') {
      els['location-status'].textContent =
        'Notifikasi peringatan sudah aktif. Ia hanya berbunyi saat aplikasi terbuka; ' +
        'peringatan seluler pemerintah yang menembus silent adalah Cell Broadcast, di luar aplikasi web.';
      return;
    }
    if (Notification.permission === 'denied') {
      els['location-status'].textContent =
        'Notifikasi ditolak browser. Aktifkan izin notifikasi untuk situs ini di pengaturan browser bila ingin peringatan berbunyi saat aplikasi terbuka.';
      return;
    }
    Notification.requestPermission().then(function () {
      updateNotifyBtn();
      if (Notification.permission === 'granted') notifyNewAlerts();
    }).catch(function () { updateNotifyBtn(); });
  });
  window.addEventListener('online', function () { render(); loadWeather(true); });
  window.addEventListener('offline', render);
  window.addEventListener('resize', function () {
    drawSkyFrame(performance.now(), false); startSky(); updateQuickNav();
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', function () {
      drawSkyFrame(performance.now(), false); startSky(); updateQuickNav();
    });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { stopSky(); return; }
    startSky();
    /* Kembali terlihat: cuaca diperbarui bila sudah basi >2 menit,
       agar background benar-benar mengikuti kondisi sekarang. */
    if (Date.now() - weatherLastFetchAt > 120000) loadWeather(true);
    checkLocationMoved();
  });
  setInterval(function () {
    if (!document.hidden) checkLocationMoved();
  }, 5 * 60 * 1000);
  setInterval(function () {
    if (!document.hidden) loadWeather(false);
  }, WEATHER_REFRESH_MS);

  /* Di APK aset sudah offline dari dalam paket; service worker di WebView
     lewat origin appassets tidak diperlukan dan bisa mengganggu. */
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0 && !IS_APK) {
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      /* SW baru mengambil alih: muat ulang sekali agar index/style/app
         selalu sepasang seversi, tidak tercampur cache lama. */
      if (hadController && !sessionStorage.getItem('ts-sw-reloaded')) {
        try { sessionStorage.setItem('ts-sw-reloaded', '1'); } catch (e) {}
        location.reload();
      }
    });
    navigator.serviceWorker.register('./sw.js').catch(function () {});
  }

  window.TemanSaenghwal = { version: APP_VERSION, refresh: refresh, state: state,
    settings: function () { return settings; }, buildFeeds: buildFeeds,
    activeProfile: activeProfile, activeRegions: activeRegions,
    useMyLocation: useMyLocation, useManualMode: useManualMode,
    checkLocationMoved: checkLocationMoved,
    activeRegionSignature: activeRegionSignature,
    activeRegionDescription: activeRegionDescription,
    activeCountryCode: activeCountryCode, profileFor: profileFor,
    feedUrl: feedUrl, naverUrl: naverUrl,
    reverseGeocode: reverseGeocode, alertItems: alertItems,
    openReader: openReader, closeReader: closeReader,
    openSettingsPanel: openSettingsPanel, closeSettingsPanel: closeSettingsPanel,
    goHome: goHome, scrollPageTop: scrollPageTop, updateQuickNav: updateQuickNav,
    setRegion: setRegion, scrollShelf: scrollShelf, dedupe: dedupe,
    fixTranslationTerms: fixTranslationTerms, renderDiag: renderDiag,
    detectKeywords: detectKeywords,
    isPmiRelevant: isPmiRelevant, splitTextChunks: splitTextChunks,
    weather: function () { return weatherState; },
    weatherSource: function () { return weatherSource; },
    loadWeather: loadWeather, regionShortLabel: regionShortLabel,
    widgetPayload: widgetPayload, pushWidgetData: pushWidgetData };
  applySettingsToUi();
  updateQuickNav();
  tickClock(); setInterval(tickClock, 30000);
  startSky();
  loadCache(); render();
  refresh();
})();
