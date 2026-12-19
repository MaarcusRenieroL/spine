#!/usr/bin/env bash
# Publish the current build to GitHub Releases, where the app looks for updates.
#
#   ./scripts/build-android-apk.sh
#   ./scripts/publish-release.sh
#
# Requires the GitHub CLI (`brew install gh` then `gh auth login`). Release
# assets are free and unlimited on GitHub — no LFS, no storage bill.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_JSON="$ROOT_DIR/apps/mobile/app.json"

VERSION="$(node -e 'console.log(require(process.argv[1]).expo.version)' "$APP_JSON")"
VERSION_CODE="$(node -e 'console.log(require(process.argv[1]).expo.android?.versionCode ?? 1)' "$APP_JSON")"

TAG="v${VERSION}"
APK_NAME="spine-v${VERSION}-build${VERSION_CODE}.apk"
APK="$ROOT_DIR/releases/$APK_NAME"

if [[ ! -f "$APK" ]]; then
  echo "No APK at $APK — run ./scripts/build-android-apk.sh first." >&2
  exit 1
fi

if [[ ! -f "${APK}.sha256" ]]; then
  echo "No checksum at ${APK}.sha256 — run ./scripts/build-android-apk.sh first." >&2
  exit 1
fi

if ! command -v gh >/dev/null; then
  cat >&2 <<EOF
The GitHub CLI is not installed.

  brew install gh
  gh auth login

Then rerun this script. (Alternatively attach the APK by hand at
https://github.com/MaarcusRenieroL/spine/releases/new — the tag must be
${TAG} and the asset must keep its filename, or the app will not see it.)
EOF
  exit 1
fi

NOTES_FILE="$ROOT_DIR/releases/${APK_NAME%.apk}.notes.md"
TEMP_NOTES=""
cleanup() {
  if [[ -n "$TEMP_NOTES" && -f "$TEMP_NOTES" ]]; then
    rm -f "$TEMP_NOTES"
  fi
}
trap cleanup EXIT

if [[ ! -f "$NOTES_FILE" ]]; then
  TEMP_NOTES="$(mktemp)"
  NOTES_FILE="$TEMP_NOTES"
  {
    echo "Built from $(git -C "$ROOT_DIR" rev-parse --short HEAD) on $(date -u +%Y-%m-%dT%H:%MZ)."
    echo
    echo '```'
    cat "${APK}.sha256"
    echo '```'
  } > "$NOTES_FILE"
fi

if gh release view "$TAG" >/dev/null 2>&1; then
  echo "Release $TAG exists; replacing its assets."
  gh release upload "$TAG" "$APK" "${APK}.sha256" --clobber
else
  echo "Creating release $TAG..."
  gh release create "$TAG" "$APK" "${APK}.sha256" \
    --title "Spine ${VERSION} (build ${VERSION_CODE})" \
    --notes-file "$NOTES_FILE"
fi

echo "Published: $(gh release view "$TAG" --json url -q .url)"
