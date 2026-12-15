#!/usr/bin/env bash
# Build a signed, installable APK without Gradle:
# aapt2 (resources+assets) -> javac -> d8 (dex) -> zipalign -> apksigner
set -euo pipefail

ROOT="$HOME/workspace/teman-saenghwal"
TOOLCHAIN_ROOT="$HOME/workspace/japan-winter-app"
TOOLCHAIN="$TOOLCHAIN_ROOT/toolchain"
export JAVA_HOME="$TOOLCHAIN/jdk"
export PATH="$JAVA_HOME/bin:$PATH"
SDK="$TOOLCHAIN/android-sdk"
BT="$SDK/build-tools/34.0.0"
ANDROID_JAR="$SDK/platforms/android-34/android.jar"
APP="$ROOT/app/src/main"
BUILD="$ROOT/build"
OUT_DIR="$ROOT/dist"
mkdir -p "$BUILD" "$OUT_DIR"

# Always ship the latest fixed HTML + PWA companions inside the APK
# Package aktif com.wahyurizki.temansaenghwal (Teman Saenghwal Baru) v4.2 + widget layar utama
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
  --version-code 18 \
  --version-name "4.2" \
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
KEYSTORE="$ROOT/teman-saenghwal-release.keystore"
KEYPASS_FILE="$ROOT/.keystore-password"
if [ ! -f "$KEYSTORE" ]; then
  if [ ! -f "$KEYPASS_FILE" ]; then
    python3 -c "import secrets,string; print(''.join(secrets.choice(string.ascii_letters+string.digits) for _ in range(24)))" > "$KEYPASS_FILE"
    chmod 600 "$KEYPASS_FILE"
  fi
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -alias temansaenghwal \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$(cat "$KEYPASS_FILE")" \
    -keypass "$(cat "$KEYPASS_FILE")" \
    -dname "CN=Teman Saenghwal, O=Wahyu Rizki, C=ID"
fi

FINAL="$OUT_DIR/Teman-Saenghwal-Baru-v4.2.apk"
echo "== apksigner sign =="
"$BT/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias temansaenghwal \
  --ks-pass "pass:$(cat "$KEYPASS_FILE")" \
  --key-pass "pass:$(cat "$KEYPASS_FILE")" \
  --out "$FINAL" \
  "$BUILD/aligned.apk"

echo "== verify =="
"$BT/apksigner" verify --verbose "$FINAL"
"$BT/aapt2" dump badging "$FINAL" | head -20
ls -lh "$FINAL"
echo "APK OK: $FINAL"
