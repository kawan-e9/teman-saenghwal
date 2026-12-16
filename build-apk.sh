#!/usr/bin/env bash
# Build a signed, installable APK without Gradle:
# aapt2 (resources+assets) -> javac -> d8 (dex) -> zipalign -> apksigner
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
# Toolchain yang benar-benar ada di mesin ini (sama dengan Bus Radar).
TOOLCHAIN_ROOT="${TOOLCHAIN_ROOT:-$HOME/workspace/.build-kawan}"
export JAVA_HOME="$TOOLCHAIN_ROOT/jdk"
export PATH="$JAVA_HOME/bin:$PATH"
BT="$TOOLCHAIN_ROOT/bt/android-15"
ANDROID_JAR="$TOOLCHAIN_ROOT/plat/android-35/android.jar"
APP="$ROOT/app/src/main"
BUILD="$ROOT/build"
OUT_DIR="$ROOT/dist"
mkdir -p "$BUILD" "$OUT_DIR"

# Always ship the latest fixed HTML + PWA companions inside the APK
# Package aktif com.wahyurizki.temansaenghwal (Teman Saenghwal Baru) v4.3
# Ikon PNG tidak disimpan di repo: dibuat dari icon.svg tiap build.
python3 "$ROOT/tools/buat-ikon.py"
mkdir -p "$APP/assets"
cp "$ROOT/index.html" "$ROOT/style.css" "$ROOT/app.js" "$ROOT/manifest.json" "$ROOT/sw.js" "$ROOT/icon.svg" "$ROOT/icon-192.png" "$ROOT/icon-512.png" "$APP/assets/"

echo "== aapt2 compile resources =="
rm -rf "$BUILD/compiled" "$BUILD/gen" "$BUILD/classes" "$BUILD/dex"
mkdir -p "$BUILD/compiled" "$BUILD/gen" "$BUILD/classes" "$BUILD/dex"
"$BT/aapt2" compile --dir "$APP/res" -o "$BUILD/compiled/res.zip"

echo "== aapt2 link =="
"$BT/aapt2" link \
  -o "$BUILD/unsigned.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$APP/AndroidManifest.xml" \
  -A "$APP/assets" \
  -R "$BUILD/compiled/res.zip" \
  --java "$BUILD/gen" \
  --min-sdk-version 26 \
  --target-sdk-version 34 \
  --version-code 19 \
  --version-name "4.3" \
  --auto-add-overlay

echo "== javac =="
# Semua Java package aktif dikompilasi (MainActivity + widget).
# File Java package lama yang mungkin tertinggal yatim di repo
# remote tidak boleh ikut: pencarian dibatasi folder package aktif.
find "$BUILD/gen" -name '*.java' > "$BUILD/sources.txt"
find "$APP/java/com/wahyurizki/temansaenghwal" -name '*.java' >> "$BUILD/sources.txt"
javac -encoding UTF-8 -source 8 -target 8 \
  -bootclasspath "$ANDROID_JAR" \
  -d "$BUILD/classes" \
  @"$BUILD/sources.txt"

echo "== d8 dex =="
# shellcheck disable=SC2046
"$BT/d8" --lib "$ANDROID_JAR" --min-api 26 --output "$BUILD/dex" \
  $(find "$BUILD/classes" -name '*.class')

echo "== pack dex into apk =="
python3 - "$BUILD/unsigned.apk" "$BUILD/dex/classes.dex" <<'PY'
import sys, zipfile
apk, dex = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk, "a", compression=zipfile.ZIP_STORED) as z:
    z.write(dex, "classes.dex")
print("classes.dex added")
PY

echo "== zipalign =="
"$BT/zipalign" -f -p 4 "$BUILD/unsigned.apk" "$BUILD/aligned.apk"
"$BT/zipalign" -c -p 4 "$BUILD/aligned.apk" && echo "zipalign OK"

echo "== signing key =="
# Kunci tetap Muse yang sama dengan Eumseong Bus Radar (keputusan
# pengguna 2026-12-16) agar revisi berikutnya tinggal ditimpa tanpa
# uninstall. Sekali ini saja aplikasi lama (kunci lain) mungkin perlu
# di-uninstall dulu; data localStorage ikut terhapus.
KEYSTORE="${KEYSTORE:-$HOME/workspace/github-update/eumseongbusradar/eumseong-bus-release.keystore}"
KEYPASS_FILE="${KEYPASS_FILE:-$HOME/workspace/github-update/eumseongbusradar/.keystore-password}"
if [ ! -f "$KEYSTORE" ] || [ ! -f "$KEYPASS_FILE" ]; then
  echo "Keystore tetap Muse tidak ditemukan: $KEYSTORE" >&2
  exit 1
fi

FINAL="$OUT_DIR/Teman-Saenghwal-Baru-v4.3.apk"
echo "== apksigner sign =="
"$BT/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias eumseongbus \
  --ks-pass "pass:$(cat "$KEYPASS_FILE")" \
  --key-pass "pass:$(cat "$KEYPASS_FILE")" \
  --out "$FINAL" \
  "$BUILD/aligned.apk"

echo "== verify =="
"$BT/apksigner" verify --verbose "$FINAL"
"$BT/aapt2" dump badging "$FINAL" | head -20
ls -lh "$FINAL"
echo "APK OK: $FINAL"
