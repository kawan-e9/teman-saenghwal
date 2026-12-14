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
             "icon-192.png", "icon-512.png", "README.md"]:
    if not (ROOT / name).is_file():
        problems.append(f"berkas hilang: {name}")

try:
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    for icon in manifest.get("icons", []):
        if not (ROOT / icon["src"].removeprefix("./")).is_file():
            problems.append(f"ikon manifest hilang: {icon['src']}")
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
                   "reader-desc-wrap", "reader-source", "reader-google"]:
    if f'id="{element_id}"' not in html:
        problems.append(f"lembar baca hilang: {element_id}")
for marker in ["translate.googleapis.com/translate_a/single", "api.mymemory.translated.net",
               "lingva.ml", "libretranslate.de", "openReader", "APP_VERSION = '1.3'"]:
    if marker not in app:
        problems.append(f"penanda v1.3 hilang di app.js: {marker}")
if "v1.3" not in html:
    problems.append("versi v1.3 tidak tampil di index.html")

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
