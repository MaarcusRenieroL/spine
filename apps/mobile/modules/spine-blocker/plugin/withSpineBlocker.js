const { withAndroidManifest } = require("expo/config-plugins");

function ensurePermission(list, name) {
  if (!list.some((p) => p.$?.["android:name"] === name)) {
    list.push({ $: { "android:name": name } });
  }
}

function upsertByName(list, name, entry) {
  const idx = list.findIndex((item) => item.$?.["android:name"] === name);
  if (idx === -1) {
    list.push(entry);
  } else {
    list[idx] = entry;
  }
}

function withSpineBlocker(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest["uses-permission"] = manifest["uses-permission"] || [];
    ensurePermission(manifest["uses-permission"], "android.permission.PACKAGE_USAGE_STATS");
    ensurePermission(manifest["uses-permission"], "android.permission.SYSTEM_ALERT_WINDOW");
    ensurePermission(manifest["uses-permission"], "android.permission.FOREGROUND_SERVICE");
    ensurePermission(
      manifest["uses-permission"],
      "android.permission.FOREGROUND_SERVICE_SPECIAL_USE",
    );
    ensurePermission(manifest["uses-permission"], "android.permission.RECEIVE_BOOT_COMPLETED");
    ensurePermission(manifest["uses-permission"], "android.permission.SCHEDULE_EXACT_ALARM");
    ensurePermission(manifest["uses-permission"], "android.permission.QUERY_ALL_PACKAGES");

    const app = manifest.application?.[0];
    if (!app) return cfg;

    app.service = app.service || [];
    app.receiver = app.receiver || [];
    app.activity = app.activity || [];

    upsertByName(app.service, "com.spine.blocker.SpineBlockerAccessibilityService", {
      $: {
        "android:name": "com.spine.blocker.SpineBlockerAccessibilityService",
        "android:label": "Spine App Blocker",
        "android:permission": "android.permission.BIND_ACCESSIBILITY_SERVICE",
        "android:exported": "true",
      },
      "intent-filter": [
        {
          action: [{ $: { "android:name": "android.accessibilityservice.AccessibilityService" } }],
        },
      ],
      "meta-data": [
        {
          $: {
            "android:name": "android.accessibilityservice",
            "android:resource": "@xml/spine_accessibility_service",
          },
        },
      ],
    });

    upsertByName(app.service, "com.spine.blocker.SpineDnsVpnService", {
      $: {
        "android:name": "com.spine.blocker.SpineDnsVpnService",
        "android:label": "Spine NSFW DNS Guard",
        "android:permission": "android.permission.BIND_VPN_SERVICE",
        "android:exported": "true",
        "android:foregroundServiceType": "specialUse",
      },
      "intent-filter": [
        {
          action: [{ $: { "android:name": "android.net.VpnService" } }],
        },
      ],
    });

    upsertByName(app.receiver, "com.spine.blocker.SpineDeviceAdminReceiver", {
      $: {
        "android:name": "com.spine.blocker.SpineDeviceAdminReceiver",
        "android:label": "Spine Anti-Tamper Guard",
        "android:permission": "android.permission.BIND_DEVICE_ADMIN",
        "android:exported": "true",
      },
      "intent-filter": [
        {
          action: [{ $: { "android:name": "android.app.action.DEVICE_ADMIN_ENABLED" } }],
        },
      ],
      "meta-data": [
        {
          $: {
            "android:name": "android.app.device_admin",
            "android:resource": "@xml/spine_device_admin",
          },
        },
      ],
    });

    upsertByName(app.receiver, "com.spine.blocker.SpineHardBlockAlarmReceiver", {
      $: {
        "android:name": "com.spine.blocker.SpineHardBlockAlarmReceiver",
        "android:exported": "false",
      },
      "intent-filter": [
        {
          action: [{ $: { "android:name": "android.intent.action.BOOT_COMPLETED" } }],
        },
      ],
    });

    upsertByName(app.activity, "com.spine.blocker.SpineBlockingOverlayActivity", {
      $: {
        "android:name": "com.spine.blocker.SpineBlockingOverlayActivity",
        "android:exported": "false",
        "android:excludeFromRecents": "true",
        "android:launchMode": "singleTop",
        "android:theme": "@android:style/Theme.DeviceDefault.NoActionBar.Fullscreen",
      },
    });

    return cfg;
  });
}

module.exports = withSpineBlocker;
