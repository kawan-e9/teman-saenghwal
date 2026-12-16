#!/usr/bin/env python3
"""Gerbang pra-push Teman Saenghwal: berkas inti, nama, manifest, aset SW, sintaks JS."""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
problems = []

for name in ["index.html", "style.css", "app.js", "sw.js", "manifest.json",
             "icon.svg", "icon-192.png", "icon-512.png", "README.md"]:
    if not (ROOT / name).is_file():
        problems.append(f"berkas hilang: {name}")

try:
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    for icon in manifest.get("icons", []):
        if not (ROOT / icon["src"].removeprefix("./")).is_file():
            problems.append(f"ikon manifest hilang: {icon['src']}")
    # Syarat instal PWA Chrome: nama, start_url, display standalone, dan
    # ikon yang benar-benar ada di repo. Ikon PNG tidak ikut terpush
    # (snapshot menolak biner), jadi ikon instal wajib icon.svg sizes any.
    for field in ["name", "short_name", "start_url"]:
        if not manifest.get(field):
            problems.append(f"manifest tanpa {field}")
    if manifest.get("display") != "standalone":
        problems.append("manifest display bukan standalone")
    svg_icons = [i for i in manifest.get("icons", [])
                 if i.get("src", "").endswith("icon.svg")]
    if not svg_icons:
        problems.append("manifest tanpa ikon icon.svg")
    elif svg_icons[0].get("sizes") != "any" or \
            "maskable" not in svg_icons[0].get("purpose", ""):
        problems.append("ikon icon.svg harus sizes any + purpose any maskable")
except Exception as e:  # noqa: BLE001
    problems.append(f"manifest tidak sah: {e}")

sw = (ROOT / "sw.js").read_text(encoding="utf-8") if (ROOT / "sw.js").is_file() else ""
for asset in re.findall(r"'\./([^']+)'", sw):
    if not (ROOT / asset.split("?")[0]).is_file():
        problems.append(f"aset sw.js hilang: {asset}")

html = (ROOT / "index.html").read_text(encoding="utf-8")
app = (ROOT / "app.js").read_text(encoding="utf-8")
for element_id in re.findall(r"getElementById\('([^']+)'\)", app):
    if f'id="{element_id}"' not in html:
        problems.append(f"id dirujuk app.js tidak ada di HTML: {element_id}")
for region in ["semua", "wilayah1", "wilayah2", "wilayah3"]:
    if f'data-region="{region}"' not in html:
        problems.append(f"tab wilayah hilang: {region}")

if "Teman Saenghwal" not in html:
    problems.append("nama Teman Saenghwal tidak ada di index.html")
if "생활" not in html:
    problems.append("subjudul 생활 tidak ada di index.html")
if "Brief Pagi Daeso" in html:
    problems.append("nama lama Brief Pagi Daeso masih ada di index.html")
try:
    if manifest.get("name") != "Teman Saenghwal" or manifest.get("short_name") != "Teman Saenghwal":
        problems.append("manifest name/short_name bukan Teman Saenghwal")
except NameError:
    pass
for element_id in ["settings-panel", "r1-label", "r1-ko", "r2-label", "r2-ko",
                   "r3-label", "r3-ko", "weather-search", "weather-lat",
                   "weather-lon", "settings-save", "settings-reset"]:
    if f'id="{element_id}"' not in html:
        problems.append(f"pengaturan hilang: {element_id}")
if "teman-senghwal-pengaturan-v1" not in app:
    problems.append("kunci pengaturan wilayah tidak ada di app.js")
if "geocoding-api.open-meteo.com" not in app:
    problems.append("geocoding Open-Meteo tidak ada di app.js")
for element_id in ["reader", "reader-backdrop", "reader-close", "reader-title",
                   "reader-original", "reader-meta",
                   "reader-inti", "reader-article", "reader-article-status",
                   "reader-desc-wrap", "reader-source", "reader-papago"]:
    if f'id="{element_id}"' not in html:
        problems.append(f"lembar baca hilang: {element_id}")
for element_id in ["locate-btn", "manual-btn", "notify-btn", "location-status",
                   "alert-zone", "hero-sub"]:
    if f'id="{element_id}"' not in html:
        problems.append(f"mode lokasi/peringatan hilang: {element_id}")
# v3.3 atas permintaan Wahyu: kotak tempel peringatan dibuang seluruhnya.
for forbidden in ["paste-alert", "Terjemahkan peringatan darurat", "dock-alert"]:
    if forbidden in html or forbidden in app:
        problems.append(f"kotak tempel peringatan masih ada: {forbidden}")
if 'data-cat="darurat"' not in html:
    problems.append("chip kategori Peringatan darurat hilang")
for cat in ["visa", "pmi"]:
    if f'data-cat="{cat}"' not in html:
        problems.append(f"chip kategori nasional hilang: {cat}")
for label in ["Visa E-9 &amp; Orang Asing", "PMI di Korea"]:
    if label not in html:
        problems.append(f"label kategori nasional tidak ada di index.html: {label}")
for marker in ["고용허가제", "E-9 비자", "E-7 비자", "외국인 근로자", "외국인력",
               "방문취업", "인도네시아 근로자", "인도네시아 이주노동자",
               "pekerja migran Indonesia", "buruh migran Indonesia", "Korea Selatan",
               "NATIONAL_FEEDS", "when:14d", "EDITION_ID"]:
    if marker not in app:
        problems.append(f"penanda kategori nasional hilang di app.js: {marker}")
for marker in ["translate.googleapis.com/translate_a/single", "api.mymemory.translated.net",
               "openReader", "APP_VERSION = '4.3'",
               "navigator.geolocation", "api.bigdatacloud.net/data/reverse-geocode-client",
               "nominatim.openstreetmap.org/reverse", "useMyLocation", "useManualMode",
               "재난문자", "긴급재난", "호우경보", "앰버",
               "緊急速報", "警報", "地震", "津波",
               "JP:ja", "Cell Broadcast",
               "Notification.requestPermission", "loadArticleInti", "extractArticle",
               "HAS_BRIDGE", "IS_APK_ORIGIN", "renderDiag", "diag-status",
               "version-pill"]:
    if marker not in app:
        problems.append(f"penanda hilang di app.js: {marker}")
if "v4.3" not in html:
    problems.append("versi v4.3 tidak tampil di index.html")
if "Cell Broadcast" not in html:
    problems.append("penjelasan batasan Cell Broadcast tidak ada di index.html")
if "teman-saenghwal-v25" not in sw:
    problems.append("cache sw.js belum naik ke teman-saenghwal-v25")
if "network-first" not in sw.lower() and "Network-first" not in sw:
    problems.append("sw.js belum network-first untuk berkas inti; "
                    "index baru bisa tercampur style/app lama dari cache")
if "cache: 'reload'" not in sw:
    problems.append("install sw.js belum cache:'reload'; isi cache baru bisa warisan versi lama")
if "./icon.svg" not in sw:
    problems.append("icon.svg tidak ada di aset sw.js")
if "icon-192.png" in sw or "icon-512.png" in sw:
    problems.append("aset sw.js memuat ikon PNG yang tidak ada di repo; "
                    "cache.addAll akan gagal dan PWA tidak bisa diinstal")

# Semua kelas markup statis + dinamis app.js wajib punya aturan CSS
# (campuran versi pernah membuat tombol polos dan ikon raksasa).
css = (ROOT / "style.css").read_text(encoding="utf-8")
classes = set()
for attr in re.findall(r'class="([^"]+)"', html):
    classes.update(attr.split())
classes |= {"card", "is-alert", "tag", "region", "alert", "danger", "card-top",
            "card-title", "card-summary", "card-trans", "original", "summary",
            "meta", "actions", "read-btn", "secondary", "small", "alert-note",
            "alert-item", "empty", "badge", "offline", "btn", "active", "primary",
            "visa", "pmi",
            "place-title", "feed-summary", "feed-detail", "single",
            "spinning"}
for cls in sorted(classes):
    if not re.search(r"\." + re.escape(cls) + r"(?=[\s,{:.\[])",
                     css) and f".{cls}" not in html.split("</style>")[0]:
        problems.append(f"kelas markup tanpa aturan CSS: .{cls}")
# Ikon SVG statis wajib width/height agar tidak membesar walau CSS gagal.
for svg in re.findall(r"<svg[^>]*>", html):
    if "width=" not in svg or "height=" not in svg:
        problems.append(f"svg tanpa width/height: {svg[:80]}")
if 'style.css?v=4.3' not in html or 'app.js?v=4.3' not in html:
    problems.append("aset inti belum berversi ?v=4.3 di index.html")
if 'id="app-version"' not in html:
    problems.append("penanda versi kaki halaman hilang")
if "controllerchange" not in app:
    problems.append("app.js tanpa muat ulang sekali saat SW baru mengambil alih")
# v3.0 gabungan: bodi Kawan E9 (liquid-glass squircle, tab-pill, chip pil,
# dock bawah), carousel kartu apple-shelf ala Apple, background ambience
# Sailfish gelap. Pulley dan geser-halaman Sailfish wajib sudah dibuang.
for element_id in ["shelf-counter", "shelf-prev", "shelf-next",
                   "dock-refresh", "dock-locate", "dock-settings",
                   "settings-open-btn"]:
    if f'id="{element_id}"' not in html:
        problems.append(f"UI gabungan v3.0 hilang: {element_id}")
for marker in ["Geser kartu berita", "dock", "shelf-head", "mode-segment"]:
    if marker not in html:
        problems.append(f"penanda UI gabungan tidak ada di index.html: {marker}")
for marker in ["scrollShelf", "updateShelfCounter", "shelfSuppressClick",
               "pushOverlay", "popstate", "history.pushState", "history.back",
               "openSettingsPanel", "isPmiRelevant", "isNationalRelevant",
               "splitTextChunks", "translateLong"]:
    if marker not in app:
        problems.append(f"penanda v3.0 hilang di app.js: {marker}")
css_text = css
for marker in ["--accent", ".dock{", ".shelf-head", "scroll-snap-type:x mandatory",
               "scroll-snap-align:center", "border-radius:28px",
               "backdrop-filter:blur(18px)", "ambience-breathe",
               "overflow-x:clip", ".reader{"]:
    if marker not in css_text:
        problems.append(f"penanda gabungan Kawan E9/Apple/Sailfish hilang di style.css: {marker}")
for forbidden in ["pulley", "Tarik untuk menu", "page-dots", "page-dot"]:
    if forbidden in html or forbidden in app:
        problems.append(f"sisa UI Sailfish lama masih ada: {forbidden}")
if "stepRegion" in app or "setPulleyOpen" in app:
    problems.append("geser halaman/pulley Sailfish masih ada di app.js")
if 'id="reader-summary"' in html:
    problems.append("reader-summary pengulangan masih ada di lembar baca")
if "slice(0, 160)" in app or "part.slice(0, 500)" in app:
    problems.append("terjemahan masih dipotong pendek (160/500 karakter)")

# v2.1/v3.0: penjadwal feed, cache per-feed, kamus istilah, isi artikel lengkap,
# ringkasan RSS bersih, log sumber ringkas, judul mengikuti lokasi.
for marker in ["fetchAllFeeds", "FEED_CACHE_KEY", "cachedFeedItems",
               "rss2jsonCooldownUntil", "renderSourceLog", "feed-summary",
               "fixTranslationTerms", "TERM_FIXES", "소방병원",
               "cleanDesc", "descState", "fetchArticleText", "r.jina.ai",
               "cleanMarkdown", "place-title", "document.title"]:
    if marker not in app and marker not in html:
        problems.append(f"penanda v2.1 hilang: {marker}")
if "DAESO · EUMSEONG · GEUMWANG" in html:
    problems.append("eyebrow masih tulisan tetap DAESO/EUMSEONG/GEUMWANG")
if 'id="place-title"' not in html:
    problems.append("judul wilayah dinamis place-title hilang")
if "Promise.all(FEEDS.map(fetchFeed))" in app:
    problems.append("feed masih ditembak bersamaan semua (429/503 lapangan)")
if "(?<=" in app:
    problems.append("lookbehind regex bisa gagal parse di Safari lama")


# v3.1: bug APK berita kosong + screenshot lapangan 09.36-09.38.
# APK wajib origin https appassets + RSS native, bukan file://.
main_java_path = ROOT / "app/src/main/java/com/wahyurizki/temansaenghwal/MainActivity.java"
main_java = main_java_path.read_text(encoding="utf-8") if main_java_path.is_file() else ""
for marker in ["appassets.androidplatform.net", "shouldInterceptRequest",
               "fetchNewsNative", "isAllowedProxyUrl", "news.google.com",
               "setDomStorageEnabled(true)", "setJavaScriptEnabled(true)",
               "setAllowUniversalAccessFromFileURLs(false)"]:
    if marker not in main_java:
        problems.append(f"penanda APK v3.1 hilang di MainActivity: {marker}")
if 'loadUrl("file:' in main_java:
    problems.append("APK masih memuat aset dari file://; origin fetch null, berita gagal")
manifest_xml = (ROOT / "app/src/main/AndroidManifest.xml").read_text(encoding="utf-8")
if "android.permission.INTERNET" not in manifest_xml:
    problems.append("manifest APK tanpa izin INTERNET")
if 'android:versionCode="19"' not in manifest_xml or 'android:versionName="4.3"' not in manifest_xml:
    problems.append("manifest APK belum versionCode 19 / versionName 4.3")
build_sh = (ROOT / "build-apk.sh").read_text(encoding="utf-8")
if "--version-code 19" not in build_sh or "Teman-Saenghwal-Baru-v4.3.apk" not in build_sh:
    problems.append("build-apk.sh belum 4.3/versionCode 19")
for marker in ["IS_APK", "APK native", "/proxy?url=", "lastAttemptAt",
               "lastAttemptFailed", "btn.hidden = true"]:
    if marker not in app:
        problems.append(f"penanda v3.1 hilang di app.js: {marker}")
for marker in ["scroll-padding-inline:2px", "grid-template-columns:.72fr .92fr 1.08fr 1.12fr",
               "grid-template-columns:repeat(4,minmax(0,1fr))",
               "scroll-padding-bottom", "154px", "float:left;width:100%",
               ".action-row.single"]:
    if marker not in css_text:
        problems.append(f"penanda perbaikan UI v3.1 hilang di style.css: {marker}")
if "Notifikasi tidak didukung" in app:
    problems.append("tombol notifikasi tidak didukung masih tampil; harus disembunyikan")

# v3.2: dua-duanya Naver. Papago penerjemah utama (Google cadangan
# terakhir, Lingva dibuang), sumber berita ditambah Naver News.
for marker in ["papago.naver.com/api/text/translation", "papagoLang",
               "papagoUrl", "Papago (Naver)", "/papago?source=",
               "teman-senghwal-terjemahan-v2",
               "m.search.naver.com/search.naver", "parseNaverItems",
               "naverQuery", "naverVariant", "titlesSimilar", "titleCore",
               "visa-naver", "pmi-ko-naver", "Naver News", "provider"]:
    if marker not in app:
        problems.append(f"penanda v3.2 Papago/Naver hilang di app.js: {marker}")
if "lingva.ml" in app or "reader-google" in app or "reader-google" in html:
    problems.append("Lingva/tombol Google Translate lama masih ada; "
                    "Papago harus utama dan tombolnya Papago")
# Urutan rantai: Papago sebelum MyMemory/Libre, Google paling akhir.
try:
    chain = app[app.index("var TRANS_PROVIDERS"):]
    order = [chain.index(f"id: '{pid}'") for pid in
             ["papago", "mymemory", "google"]]
    if order != sorted(order):
        problems.append("urutan rantai terjemahan bukan Papago -> MyMemory -> Google")
except ValueError:
    problems.append("rantai TRANS_PROVIDERS tidak lengkap (papago/mymemory/google)")
for marker in ["fetchPapagoNative", "isAllowedPapagoLang",
               "papago.naver.com/api/text/translation",
               "m.search.naver.com", "search.naver.com"]:
    if marker not in main_java:
        problems.append(f"penanda v3.2 hilang di MainActivity: {marker}")
if "Papago" not in html or "Naver News" not in html:
    problems.append("panel sumber belum menyebut Papago dan Naver News")

# v3.3: origin APK tidak boleh kembali file:// lewat restoreState.
if "webView.restoreState" in main_java:
    problems.append("MainActivity masih restoreState; halaman file:// lama bisa kembali")
for marker in ["readBody", "GZIPInputStream", "clearCache(true)", "TemanSaenghwalApp/4.3"]:
    if marker not in main_java:
        problems.append(f"penanda v3.3 hilang di MainActivity: {marker}")
if 'id="version-pill"' not in html or 'id="diag-status"' not in html:
    problems.append("penanda versi hero/diagnosis v3.3 hilang di index.html")

node = shutil.which("node")
if node:
    for name in ["app.js", "sw.js"]:
        r = subprocess.run([node, "--check", str(ROOT / name)],
                           capture_output=True, text=True)
        if r.returncode != 0:
            problems.append(f"sintaks {name} gagal: {r.stderr.strip()[:300]}")
else:
    print("catatan: node tidak ada, sintaks JS tidak diperiksa")

# v4.3: izin yang dinyatakan manifest wajib benar-benar dipakai kode.
manifest_xml = (ROOT / "app/src/main/AndroidManifest.xml").read_text(encoding="utf-8")
java_all = main_java + "".join(
    f.read_text(encoding="utf-8")
    for f in (ROOT / "app/src/main/java/com/wahyurizki/temansaenghwal").glob("*.java"))
for perm, marker in [("RECEIVE_BOOT_COMPLETED", "BootReceiver"),
                     ("POST_NOTIFICATIONS", "maybeNotifySevere"),
                     ("WRITE_EXTERNAL_STORAGE", "saveToDownloads")]:
    if perm not in manifest_xml:
        problems.append(f"izin hilang dari manifest: {perm}")
    if marker not in java_all:
        problems.append(f"izin {perm} tanpa pemakai: {marker}")
for marker in ["WidgetRefreshJob", "scheduleRefresh", "setPeriodic",
               "api.open-meteo.com", "maybeShowPermissionGuide",
               "ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS"]:
    if marker not in java_all:
        problems.append(f"fitur v4.3 hilang: {marker}")
if 'android:versionCode="19"' not in manifest_xml or 'android:versionName="4.3"' not in manifest_xml:
    problems.append("manifest bukan versionCode 19 / versionName 4.3")
if problems:
    print("TIDAK LOLOS:")
    for p in problems:
        print(" -", p)
    sys.exit(1)

# v3.4: akar bug "1/3 feed gagal tetapi daftar kosong" — lemparan sinkron
# masa dingin rss2json membunuh penjadwal dan membuang hasil parsial.
for marker in ["corsproxy.link", "Promise.reject(new Error('HTTP 429 (masa dingin)'))",
               "gotPartial", "onProgress", "state.items.length"]:
    if marker not in app:
        problems.append(f"penanda v3.4 hilang di app.js: {marker}")
if "throw new Error('HTTP 429 (masa dingin)')" in app:
    problems.append("rss2json masa dingin masih throw sinkron; penjadwal bisa mati")
for dead in ["https://corsproxy.io/", "https://api.cors.lol/"]:
    if dead in app:
        problems.append(f"proksi 401 masih dipakai: {dead}")
if problems:
    print("TIDAK LOLOS:")
    for p in problems:
        print(" -", p)
    sys.exit(1)
# v3.5: web tidak error + isi artikel terperinci.
# v3.6: fitur ringkasan AI opsional dibuang atas permintaan Wahyu;
# Papago satu-satunya penerjemah isi, sisa fiturnya dilarang.
# Jalur web dari uji langsung 15 Des 2026: RSS corsproxy.link/.net,
# Naver cors.tools/proxy.cors.dev, Papago POST lewat corsproxy.link.
# AllOrigins/Codetabs/LibreTranslate mati saat diuji, wajib dibuang.
for marker in ["corsproxy.net", "cors.tools/proxy", "proxy.cors.dev",
               "raceAttempts", "providerCooldownUntil",
               "ARTICLE_SELECTORS", "blockParagraphs", "news_txt",
               "findNaverArticleByTitle", "fetchArticleHtml",
               "/article?url=", "Terjemahkan isi lengkap"]:
    if marker not in app:
        problems.append(f"penanda v3.5 hilang di app.js: {marker}")
for dead in ["api.allorigins.win", "api.codetabs.com", "libretranslate",
             "translate.argosopentech.com", "lt.vern.cc"]:
    if dead in app:
        problems.append(f"jalur mati v3.5 masih dipakai: {dead}")
for marker in ["fetchArticleNative", "isAllowedArticleUrl", "/article"]:
    if marker not in main_java:
        problems.append(f"penanda artikel native v3.5 hilang di MainActivity: {marker}")
for element_id in ["reader-papago"]:
    if f'id="{element_id}"' not in html:
        problems.append(f"elemen v3.5 hilang di index.html: {element_id}")
if "Terjemahkan isi lengkap (Papago)" not in html:
    problems.append("tombol Papago isi lengkap tidak ada di index.html")
# Sisa fitur yang dibuang v3.6 tidak boleh ada di berkas runtime.
for forbidden in ["gemini", "reader-gemini", "gemini-key",
                  "generativelanguage.googleapis.com", "x-goog-api-key",
                  "Ringkasan Gemini"]:
    if forbidden in html.lower() or forbidden in app.lower() or forbidden in css.lower():
        problems.append(f"sisa fitur ringkasan AI masih ada: {forbidden}")
if problems:
    print("TIDAK LOLOS:")
    for p in problems:
        print(" -", p)
    sys.exit(1)
# v3.7: vonis lapangan artikel 음성타임즈 via Google News isi tidak
# terambil. Dekode tautan Google, variasi pencarian Naver, pencarian
# situs media, charset EUC-KR, pengalihan JS/meta, alasan gagal jujur.
for marker in ["decodeGoogleLink", "data-n-a-sg", "Fbv4je",
               "findOnSourceSite", "SOURCE_SITE_SEARCH", "estimes.co.kr",
               "decodeHtmlBuffer", "TextDecoder", "tokenOverlap",
               "titleMatches", "articleError", "Coba lagi terjemahkan isi",
               "/googleurl?id="]:
    if marker not in app:
        problems.append(f"penanda v3.7 hilang di app.js: {marker}")
for marker in ["fetchGoogleUrlNative", "decodeHtmlBytes", "jsRedirectTarget",
               "EUC-KR", "Windows NT 10.0"]:
    if marker not in main_java:
        problems.append(f"penanda v3.7 hilang di MainActivity: {marker}")
if 'if (!"https".equals(u.getProtocol())) return false;' in main_java:
    problems.append("artikel native masih menolak HTTP; media lokal Korea hanya HTTP")
# v3.8: kategori cuaca/PMI tidak kosong, diagnosis jujur, (EPS)
# tunggal, filter grid + jumlah, daftar ringkas, spasi rapat.
for marker in ["cat: 'cuaca'", "cat: 'darurat'", "p.weather", "인니 노동자",
               "주한 인니", "koreanRemittance",
               "Cadangkan sampai 10 teratas per kategori", "shortErrorText",
               "state.attempting || state.items.length || !failed.length",
               r"(\([^()]{1,24}\))\s*\1", "renderCompact",
               "renderFilterCounts", "data-compact-idx", "filter-count"]:
    if marker not in app:
        problems.append(f"penanda v3.8 hilang di app.js: {marker}")
for marker in ['id="compact-list"', 'id="compact-count"', "Daftar ringkas",
               'class="filter-count"', 'aria-label="PMI di Korea"']:
    if marker not in html:
        problems.append(f"penanda v3.8 hilang di index.html: {marker}")
for marker in [".compact-row", ".filter-count", "min-height:48px",
               "padding:10px 12px calc(154px"]:
    if marker not in css:
        problems.append(f"penanda v3.8 hilang di style.css: {marker}")
if "overflow-x:auto;scrollbar-width:none" in css:
    problems.append("filter masih baris geser horizontal; v3.8 grid membungkus")
if problems:
    print("TIDAK LOLOS:")
    for p in problems:
        print(" -", p)
    sys.exit(1)
print("LOLOS — berkas inti, nama Teman Saenghwal, manifest, aset SW, id, tab, pengaturan, dan sintaks JS beres.")

# v3.9: filter pil ringkas tidak patah tengah kata + background
# cuaca live beranimasi Open-Meteo.
for marker in ["regionShortLabel", "Chungcheongbuk-do", "darurat: 'Siaga'",
               "keselamatan: 'Aman'", "visa: 'E-9'",
               "cloud_cover", "precipitation,rain,showers,snowfall",
               "wind_direction_10m", "wind_gusts_10m", "sunrise,sunset",
               "WEATHER_REFRESH_MS = 600000", "visibilitychange",
               "requestAnimationFrame", "prefers-reduced-motion",
               "startSky", "stopSky", "weatherSource", "belum live",
               "SKY_PALETTES", "weatherCondition", "sunMoonProgress"]:
    if marker not in app:
        problems.append(f"penanda v3.9 hilang di app.js: {marker}")
for marker in ['class="filter-panel"', 'id="weather-icon"',
               '<span class="filter-label">Siaga</span>',
               '<span class="filter-label">Aman</span>',
               'aria-label="Kebakaran dan keselamatan"',
               'aria-label="Visa E-9 dan Orang Asing"']:
    if marker not in html:
        problems.append(f"penanda v3.9 hilang di index.html: {marker}")
for marker in [".filter-panel", ".filter-label{white-space:nowrap",
               "grid-template-columns:.72fr .92fr 1.08fr 1.12fr",
               "grid-template-columns:repeat(4,minmax(0,1fr))",
               "min-height:44px"]:
    if marker not in css:
        problems.append(f"penanda v3.9 hilang di style.css: {marker}")
if "setInterval(drawSky, 300000)" in app:
    problems.append("langit masih digambar statis tiap 5 menit; v3.9 beranimasi live")
if "display:inline-flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;\n  padding:5px 2px" in css:
    problems.append("filter masih kartu kotak bertumpuk label+jumlah; v3.9 pil sebaris")
if problems:
    print("TIDAK LOLOS:")
    for p in problems:
        print(" -", p)
    sys.exit(1)
print("LOLOS v3.9 — filter pil ringkas + background cuaca live beranimasi.")

# v4.0: tombol Home + kembali ke atas, strip putih overscroll dibuang.
for marker in ["home-btn", "back-top-btn", "goHome", "updateQuickNav",
               "BACK_TOP_AFTER = 650", "forceCloseOverlays",
               "scrollPageTop", "visualViewport", "canvasH", "offsetY",
               "history.scrollRestoration = 'manual'"]:
    if marker not in app:
        problems.append(f"penanda v4.0 hilang di app.js: {marker}")
for marker in ['id="home-btn"', 'id="back-top-btn"',
               'aria-label="Home, kembali ke beranda"',
               'aria-label="Kembali ke atas"', 'class="quick-nav"']:
    if marker not in html:
        problems.append(f"penanda v4.0 hilang di index.html: {marker}")
for marker in [".quick-nav{", ".quick-nav-btn{", "width:58px;height:58px",
               "bottom:calc(84px + env(safe-area-inset-bottom))",
               "height:calc(100lvh + 288px)", "top:-96px",
               "background:#020a12;color-scheme:dark;overscroll-behavior:none",
               "overscroll-behavior:none"]:
    if marker not in css:
        problems.append(f"penanda v4.0 hilang di style.css: {marker}")
if "#sky{position:fixed;inset:0;width:100%;height:100%" in css or \
        "#sky{position:fixed;inset:0;width:100%;height:100%" in html:
    problems.append("kanvas langit masih inset:0 height:100%; strip putih bawah bisa kembali")
if problems:
    print("TIDAK LOLOS:")
    for p in problems:
        print(" -", p)
    sys.exit(1)
print("LOLOS v4.0 — Home + kembali ke atas, langit menutup lewat tepi bawah.")


# v4.1: berita/cuaca mengikuti wilayah aktif + package aktif disatukan.
strings_xml = (ROOT / "app/src/main/res/values/strings.xml").read_text(encoding="utf-8")
if 'package="com.wahyurizki.temansaenghwal"' not in manifest_xml:
    problems.append("manifest APK belum package com.wahyurizki.temansaenghwal")
if "Teman Saenghwal Baru" not in strings_xml:
    problems.append("label Android belum Teman Saenghwal Baru")
if "package com.wahyurizki.temansaenghwal;" not in main_java:
    problems.append("deklarasi package Java belum com.wahyurizki.temansaenghwal")
for old in ["id.teman.saenghwal", "package id.teman"]:
    if old in manifest_xml or old in build_sh or old in main_java:
        problems.append(f"package lama masih aktif: {old}")
if 'find "$APP/java/com/wahyurizki/temansaenghwal" -name ' not in build_sh:
    problems.append("build-apk.sh belum mengompilasi semua Java package aktif (MainActivity + widget)")
if '--version-name "4.3"' not in build_sh:
    problems.append('build-apk.sh belum --version-name "4.3"')
for marker in ["weatherMatchesRegion", "pendingWeatherSelection", "weatherSeq",
               "resetWeatherDisplay", "forLabel", "forKo",
               "activeRegionSignature", "activeRegionDescription",
               "teman-senghwal-feed-cache-v2", "bySignature",
               "feed.signature", "newsSeq", "checkLocationMoved",
               "maximumAge: 0", "regionsFromPlace", "staleDefaults",
               "Berita mengikuti:", "manualCountryCode", "activeCountryCode",
               "koreaNationalRelevant", "LOCAL_TERMS", "LANG_BY_COUNTRY"]:
    if marker not in app:
        problems.append(f"penanda v4.1 hilang di app.js: {marker}")
for forbidden in ["maximumAge: 300000", "sigCountry(c.signature)",
                  "cache per-feed\n         lama tetap boleh"]:
    if forbidden in app:
        problems.append(f"jalur basi v4.0 masih ada: {forbidden}")
for element_id in ["active-region-status"]:
    if f'id="{element_id}"' not in html:
        problems.append(f"penanda wilayah aktif hilang: {element_id}")
for marker in [".active-region-status", ".filter-note",
               "grid-template-columns:.72fr .92fr 1.08fr 1.12fr",
               "overflow:visible;text-overflow:clip"]:
    if marker not in css and marker not in html:
        problems.append(f"penanda UI v4.1 hilang: {marker}")
if problems:
    print("TIDAK LOLOS:")
    for p in problems:
        print(" -", p)
    sys.exit(1)
print("LOLOS v4.1 — wilayah aktif mengunci berita/cuaca/cache, package Baru disatukan.")


# v4.2: widget layar utama Android native.
widget_java_path = (ROOT / "app/src/main/java/com/wahyurizki/"
                    "temansaenghwal/SaenghwalWidgetProvider.java")
widget_java = (widget_java_path.read_text(encoding="utf-8")
               if widget_java_path.is_file() else "")
if not widget_java:
    problems.append("SaenghwalWidgetProvider.java hilang")
for marker in ["extends AppWidgetProvider", "RemoteViews",
               "R.layout.widget_saenghwal", "SharedPreferences",
               "teman_saenghwal_widget", "saveAndUpdate", "updateAll",
               "PendingIntent.getActivity", "FLAG_IMMUTABLE",
               "Buka aplikasi sekali", "Diperbarui "]:
    if marker not in widget_java:
        problems.append(f"penanda widget hilang di provider: {marker}")
for marker in [".SaenghwalWidgetProvider",
               "android.appwidget.action.APPWIDGET_UPDATE",
               "android.appwidget.provider",
               "@xml/widget_saenghwal_info", "@string/widget_name"]:
    if marker not in manifest_xml:
        problems.append(f"receiver widget belum lengkap di manifest: {marker}")
widget_info_path = ROOT / "app/src/main/res/xml/widget_saenghwal_info.xml"
widget_info = (widget_info_path.read_text(encoding="utf-8")
               if widget_info_path.is_file() else "")
for marker in ["<appwidget-provider", 'android:minWidth="180dp"',
               'android:minHeight="110dp"', 'android:targetCellWidth="4"',
               'android:targetCellHeight="2"',
               'android:updatePeriodMillis="1800000"',
               "@layout/widget_saenghwal", "android:previewLayout",
               'android:resizeMode="horizontal|vertical"',
               'android:widgetCategory="home_screen"',
               "@string/widget_description"]:
    if marker not in widget_info:
        problems.append(f"provider info widget belum lengkap: {marker}")
widget_layout_path = ROOT / "app/src/main/res/layout/widget_saenghwal.xml"
widget_layout = (widget_layout_path.read_text(encoding="utf-8")
                 if widget_layout_path.is_file() else "")
for marker in ['android:id="@+id/widget_root"',
               'android:id="@+id/widget_region"',
               'android:id="@+id/widget_weather"',
               'android:id="@+id/widget_headline"',
               'android:id="@+id/widget_updated"',
               "@drawable/widget_background",
               "Buka aplikasi sekali"]:
    if marker not in widget_layout:
        problems.append(f"layout widget belum lengkap: {marker}")
if not (ROOT / "app/src/main/res/drawable/widget_background.xml").is_file():
    problems.append("drawable latar widget hilang")
if "widget_name" not in strings_xml or "widget_description" not in strings_xml:
    problems.append("string nama/deskripsi widget hilang")
for marker in ["updateWidget", "SaenghwalWidgetProvider.saveAndUpdate"]:
    if marker not in main_java:
        problems.append(f"jembatan widget hilang di MainActivity: {marker}")
for marker in ["widgetPayload", "pushWidgetData",
               "AndroidBridge.updateWidget", "lastWidgetPayload"]:
    if marker not in app:
        problems.append(f"jembatan data widget hilang di app.js: {marker}")
if app.count("pushWidgetData();") < 4:
    problems.append("pushWidgetData belum dipanggil dari render/cuaca/reset/kartu teratas")
# Aset APK wajib sinkron byte-identik dengan berkas root.
for name in ["index.html", "style.css", "app.js", "manifest.json", "sw.js"]:
    asset = ROOT / "app/src/main/assets" / name
    if not asset.is_file() or asset.read_bytes() != (ROOT / name).read_bytes():
        problems.append(f"aset APK tidak sinkron: {name}")
if problems:
    print("TIDAK LOLOS:")
    for p in problems:
        print(" -", p)
    sys.exit(1)
print("LOLOS v4.3 — refresh widget latar, notifikasi cuaca buruk, panduan izin.")
