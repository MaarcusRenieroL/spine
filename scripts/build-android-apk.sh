#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export PATH="$ANDROID_HOME/platform-tools:$PATH"
export NODE_ENV=production
export CI=1

if [[ ! -d "$ANDROID_HOME" ]]; then
  echo "Android SDK not found at $ANDROID_HOME" >&2
  exit 1
fi

APP_JSON="$ROOT_DIR/apps/mobile/app.json"
VERSION="$(node -e 'const d = require(process.argv[1]); console.log(d.expo.version);' "$APP_JSON")"
VERSION_CODE="$(node -e 'const d = require(process.argv[1]); console.log(d.expo.android?.versionCode ?? 1);' "$APP_JSON")"

echo "Building Spine Android release APK v${VERSION} (build ${VERSION_CODE})..."

cd "$ROOT_DIR/apps/mobile"
npx expo prebuild --platform android

cd "$ROOT_DIR/apps/mobile/android"
./gradlew assembleRelease

SRC_APK="$ROOT_DIR/apps/mobile/android/app/build/outputs/apk/release/app-release.apk"
if [[ ! -f "$SRC_APK" ]]; then
  echo "Expected APK not found at $SRC_APK" >&2
  exit 1
fi

RELEASES_DIR="$ROOT_DIR/releases"
mkdir -p "$RELEASES_DIR"

APK_NAME="spine-v${VERSION}-build${VERSION_CODE}.apk"
DEST_APK="$RELEASES_DIR/$APK_NAME"
cp "$SRC_APK" "$DEST_APK"

(
  cd "$RELEASES_DIR"
  shasum -a 256 "$APK_NAME" > "${APK_NAME}.sha256"
)

echo "Built APK: $DEST_APK"
ls -lh "$DEST_APK"
cat "${DEST_APK}.sha256"
