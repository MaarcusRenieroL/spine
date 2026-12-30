const fs = require("node:fs");
const path = require("node:path");
const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

/**
 * Permit plain-HTTP requests to the user's self-hosted Spine server.
 *
 * Android blocks cleartext traffic by default once targetSdk >= 28, which makes
 * release builds unable to reach `http://<server>:3000` (the debug build gets
 * away with it via the debug manifest). Furthermore, `network_security_config.xml`
 * overrides `android:usesCleartextTraffic="true"` if `<base-config>` is `false`.
 * Spine traffic already travels inside a WireGuard-encrypted Tailscale tunnel, so
 * allowing cleartext here does not put it on the wire unencrypted.
 */
function withCleartextTraffic(config) {
  const withManifest = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (app) {
      app.$ = app.$ || {};
      app.$["android:usesCleartextTraffic"] = "true";
    }
    return cfg;
  });

  return withDangerousMod(withManifest, [
    "android",
    async (cfg) => {
      const xmlPath = path.join(
        cfg.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "res",
        "xml",
        "network_security_config.xml",
      );
      if (fs.existsSync(xmlPath)) {
        const raw = fs.readFileSync(xmlPath, "utf8");
        const updated = raw.replace(
          /<base-config\s+cleartextTrafficPermitted="false"\s*\/>/,
          '<base-config cleartextTrafficPermitted="true" />',
        );
        if (updated !== raw) {
          fs.writeFileSync(xmlPath, updated, "utf8");
        }
      }
      return cfg;
    },
  ]);
}

module.exports = withCleartextTraffic;
