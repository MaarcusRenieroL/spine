#!/usr/bin/env bash
# Bump Spine's version in lockstep across all packages, apps, mobile manifests,
# native module build files, shared runtime constant, and landing page.
#
# Usage: ./scripts/bump-version.sh <major.minor.patch> [buildNumber]
set -euo pipefail

if [[ $# -lt 1 || $# -gt 2 ]]; then
  echo "Usage: $0 <major.minor.patch> [buildNumber]" >&2
  exit 1
fi

VERSION="$1"
if [[ ! "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Invalid SemVer '$VERSION' — expected MAJOR.MINOR.PATCH (e.g. 1.8.0)" >&2
  exit 1
fi

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_JSON="$ROOT_DIR/apps/mobile/app.json"

if [[ $# -eq 2 ]]; then
  BUILD_NUMBER="$2"
else
  BUILD_NUMBER="$(node -e 'console.log(require(process.argv[1]).expo.android?.versionCode ?? 1)' "$APP_JSON")"
fi

if [[ ! "$BUILD_NUMBER" =~ ^[1-9][0-9]*$ ]]; then
  echo "Invalid buildNumber '$BUILD_NUMBER' — expected a positive integer" >&2
  exit 1
fi

node - "$ROOT_DIR" "$VERSION" "$BUILD_NUMBER" <<'NODE'
const fs = require("node:fs");
const path = require("node:path");

const [rootDir, version, buildNumberStr] = process.argv.slice(2);
const buildNumber = Number(buildNumberStr);

function updateJson(relPath, mutator) {
  const fullPath = path.join(rootDir, relPath);
  const data = JSON.parse(fs.readFileSync(fullPath, "utf8"));
  mutator(data);
  fs.writeFileSync(fullPath, `${JSON.stringify(data, null, 2)}\n`);
}

function updateText(relPath, mutator) {
  const fullPath = path.join(rootDir, relPath);
  const original = fs.readFileSync(fullPath, "utf8");
  const next = mutator(original);
  if (next !== original) {
    fs.writeFileSync(fullPath, next);
  }
}

// 1. All package.json files
const packageJsonPaths = [
  "package.json",
  "packages/api-client/package.json",
  "packages/core/package.json",
  "packages/crypto/package.json",
  "packages/db/package.json",
  "packages/types/package.json",
  "packages/ui/package.json",
  "apps/landing/package.json",
  "apps/mac-daemon/package.json",
  "apps/mobile/package.json",
  "apps/server/package.json",
  "apps/web/package.json",
  "apps/mobile/modules/spine-blocker/package.json",
  "apps/mobile/modules/spine-live-surface/package.json",
  "apps/mobile/modules/spine-system-hooks/package.json",
  "apps/mobile/modules/spine-widgets/package.json",
];

for (const rel of packageJsonPaths) {
  updateJson(rel, (pkg) => {
    pkg.version = version;
  });
}

// 2. Shared runtime constant
updateText("packages/types/src/index.ts", (src) =>
  src.replace(
    /export const SPINE_VERSION = "[^"]+";/,
    `export const SPINE_VERSION = "${version}";`,
  ),
);

// 3. Expo app.json
updateJson("apps/mobile/app.json", (cfg) => {
  cfg.expo.version = version;
  cfg.expo.ios = cfg.expo.ios ?? {};
  cfg.expo.ios.buildNumber = buildNumberStr;
  cfg.expo.android = cfg.expo.android ?? {};
  cfg.expo.android.versionCode = buildNumber;
});

// 4. Android app/build.gradle
updateText("apps/mobile/android/app/build.gradle", (src) =>
  src
    .replace(/versionCode \d+/, `versionCode ${buildNumber}`)
    .replace(/versionName "[^"]+"/, `versionName "${version}"`),
);

// 5. iOS Info.plist
updateText("apps/mobile/ios/Spine/Info.plist", (src) =>
  src
    .replace(
      /(<key>CFBundleShortVersionString<\/key>\s*<string>)[^<]+(<\/string>)/,
      `$1${version}$2`,
    )
    .replace(
      /(<key>CFBundleVersion<\/key>\s*<string>)[^<]+(<\/string>)/,
      `$1${buildNumberStr}$2`,
    ),
);

// 6. Native Android modules
const moduleBuildGradles = [
  "apps/mobile/modules/spine-blocker/android/build.gradle",
  "apps/mobile/modules/spine-live-surface/android/build.gradle",
  "apps/mobile/modules/spine-system-hooks/android/build.gradle",
  "apps/mobile/modules/spine-widgets/android/build.gradle",
];

for (const rel of moduleBuildGradles) {
  updateText(rel, (src) =>
    src
      .replace(/version = '[^']+'/, `version = '${version}'`)
      .replace(/versionCode \d+/, `versionCode ${buildNumber}`)
      .replace(/versionName "[^"]+"/, `versionName "${version}"`),
  );
}

// 7. Landing page copy & release link
updateText("apps/landing/src/app/page.tsx", (src) =>
  src
    .replace(
      /v\d+\.\d+\.\d+ APK on Android/g,
      `v${version} APK on Android`,
    )
    .replace(
      /v\d+\.\d+\.\d+ (?:build|\(build) \d+\)? standalone/g,
      `v${version} (build ${buildNumber}) standalone`,
    )
    .replace(
      /Spine v\d+\.\d+\.\d+ (?:build|\(build) \d+\)? \(78 MB\)/g,
      `Spine v${version} (build ${buildNumber})`,
    )
    .replace(
      /https:\/\/github\.com\/MaarcusRenieroL\/spine\/raw\/v1\.0\.0\/releases\/spine-v1\.0\.0-build1\.apk/g,
      "https://github.com/MaarcusRenieroL/spine/releases/latest",
    ),
);
NODE

echo "Bumped Spine to v${VERSION} (build ${BUILD_NUMBER}) across all packages and manifests."
