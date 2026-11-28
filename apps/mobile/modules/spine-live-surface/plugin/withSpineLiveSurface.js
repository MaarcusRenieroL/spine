const { withAndroidManifest, withInfoPlist } = require("@expo/config-plugins");

function withSpineLiveSurface(config) {
  const withIos = withInfoPlist(config, (cfg) => {
    cfg.modResults.NSSupportsLiveActivities = true;
    return cfg;
  });

  return withAndroidManifest(withIos, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest["uses-permission"] = manifest["uses-permission"] || [];
    const perms = manifest["uses-permission"];
    const hasPromoted = perms.some(
      (p) => p.$?.["android:name"] === "android.permission.POST_PROMOTED_NOTIFICATIONS",
    );
    if (!hasPromoted) {
      perms.push({
        $: { "android:name": "android.permission.POST_PROMOTED_NOTIFICATIONS" },
      });
    }

    const app = manifest.application?.[0];
    if (app) {
      app.receiver = app.receiver || [];
      const hasReceiver = app.receiver.some(
        (r) => r.$?.["android:name"] === "com.spine.livesurface.SpineLiveActionReceiver",
      );
      if (!hasReceiver) {
        app.receiver.push({
          $: {
            "android:name": "com.spine.livesurface.SpineLiveActionReceiver",
            "android:exported": "false",
          },
        });
      }
    }
    return cfg;
  });
}

module.exports = withSpineLiveSurface;
