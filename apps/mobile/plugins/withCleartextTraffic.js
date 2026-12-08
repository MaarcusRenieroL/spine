const { withAndroidManifest } = require("expo/config-plugins");

/**
 * Permit plain-HTTP requests to the user's self-hosted Spine server.
 *
 * Android blocks cleartext traffic by default once targetSdk >= 28, which makes
 * release builds unable to reach `http://<server>:3000` (the debug build gets
 * away with it via the debug manifest). Spine traffic already travels inside a
 * WireGuard-encrypted Tailscale tunnel, so allowing cleartext here does not put
 * it on the wire unencrypted. Remove this plugin once the server is served over
 * HTTPS (e.g. `tailscale serve`).
 */
function withCleartextTraffic(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (app) {
      app.$ = app.$ || {};
      app.$["android:usesCleartextTraffic"] = "true";
    }
    return cfg;
  });
}

module.exports = withCleartextTraffic;
