#!/usr/bin/env bash
# Install the Spine release APK on a connected phone.
#
#   ./scripts/install-android-apk.sh             install the newest APK in releases/
#   ./scripts/install-android-apk.sh --build      build first, then install
#   ADB_TARGET=100.115.157.19:5555 ./scripts/install-android-apk.sh
#                                                 wireless debugging over Tailscale
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
ADB="$ANDROID_HOME/platform-tools/adb"
PACKAGE="com.spine.app"

if [[ "${1:-}" == "--build" ]]; then
  "$ROOT_DIR/scripts/build-android-apk.sh"
fi

if [[ ! -x "$ADB" ]]; then
  echo "adb not found at $ADB (set ANDROID_HOME)" >&2
  exit 1
fi

if [[ -n "${ADB_TARGET:-}" ]]; then
  echo "Connecting to $ADB_TARGET..."
  "$ADB" connect "$ADB_TARGET" || true
fi

DEVICE="$("$ADB" devices | awk 'NR > 1 && $2 == "device" { print $1; exit }')"
if [[ -z "$DEVICE" ]]; then
  cat >&2 <<'EOF'
No device attached.

Plug the phone in over USB with USB debugging on, or turn on
Settings -> Developer options -> Wireless debugging and use the address it shows:

  ADB_TARGET=<phone-ip>:<port> ./scripts/install-android-apk.sh

On Android 11+ the port is random; if `adb connect` is refused, pair once with

  adb pair <phone-ip>:<pairing-port>

The phone's Tailscale address works as <phone-ip> — both machines are on the tailnet.
EOF
  exit 1
fi

APK="$(ls -t "$ROOT_DIR"/releases/spine-v*.apk | head -1)"
echo "Installing $(basename "$APK") on $DEVICE..."
"$ADB" -s "$DEVICE" install -r "$APK"
"$ADB" -s "$DEVICE" shell monkey -p "$PACKAGE" -c android.intent.category.LAUNCHER 1 >/dev/null
echo "Installed and launched $PACKAGE on $DEVICE"
