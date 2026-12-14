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
    if not (ROOT / asset).is_file():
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
                   "reader-original", "reader-meta", "reader-summary",
                   "reader-inti", "reader-article", "reader-article-status",
                   "reader-desc-wrap", "reader-source", "reader-google"]:
    if f'id="{element_id}"' not in html:
        problems.append(f"lembar baca hilang: {element_id}")
for element_id in ["locate-btn", "manual-btn", "notify-btn", "location-status",
                   "alert-zone", "hero-sub"]:
    if f'id="{element_id}"' not in html:
        problems.append(f"mode lokasi/peringatan hilang: {element_id}")
for element_id in ["paste-alert-input", "paste-alert-btn", "paste-alert-clear",
                   "paste-alert-status", "paste-alert-result", "paste-alert-inti",
                   "paste-alert-translated", "paste-alert-note"]:
    if f'id="{element_id}"' not in html:
        problems.append(f"kotak tempel peringatan hilang: {element_id}")
if "Terjemahkan peringatan darurat" not in html:
    problems.append("judul kotak tempel peringatan tidak ada di index.html")
if 'data-cat="darurat"' not in html:
    problems.append("chip kategori Peringatan darurat hilang")
for marker in ["translate.googleapis.com/translate_a/single", "api.mymemory.translated.net",
               "lingva.ml", "libretranslate.de", "openReader", "APP_VERSION = '1.4'",
               "navigator.geolocation", "api.bigdatacloud.net/data/reverse-geocode-client",
               "nominatim.openstreetmap.org/reverse", "useMyLocation", "useManualMode",
               "재난문자", "긴급재난", "호우경보", "앰버",
               "緊急速報", "警報", "地震", "津波",
               "JP:ja", "Cell Broadcast",
               "Notification.requestPermission", "loadArticleInti", "extractArticle",
               "translateAlertPaste", "extractAlertInti", "detectAlertLang", "noStore"]:
    if marker not in app:
        problems.append(f"penanda v1.4 hilang di app.js: {marker}")
if "v1.4" not in html:
    problems.append("versi v1.4 tidak tampil di index.html")
if "Cell Broadcast" not in html:
    problems.append("penjelasan batasan Cell Broadcast tidak ada di index.html")
if "teman-saenghwal-v7" not in sw:
    problems.append("cache sw.js belum naik ke teman-saenghwal-v7")
if "./icon.svg" not in sw:
    problems.append("icon.svg tidak ada di aset sw.js")
if "icon-192.png" in sw or "icon-512.png" in sw:
    problems.append("aset sw.js memuat ikon PNG yang tidak ada di repo; "
                    "cache.addAll akan gagal dan PWA tidak bisa diinstal")

node = shutil.which("node")
if node:
    for name in ["app.js", "sw.js"]:
        r = subprocess.run([node, "--check", str(ROOT / name)],
                           capture_output=True, text=True)
        if r.returncode != 0:
            problems.append(f"sintaks {name} gagal: {r.stderr.strip()[:300]}")
else:
    print("catatan: node tidak ada, sintaks JS tidak diperiksa")

if problems:
    print("TIDAK LOLOS:")
    for p in problems:
        print(" -", p)
    sys.exit(1)
print("LOLOS — berkas inti, nama Teman Saenghwal, manifest, aset SW, id, tab, pengaturan, dan sintaks JS beres.")
