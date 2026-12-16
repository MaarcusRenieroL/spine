const { withAndroidManifest } = require("expo/config-plugins");

function upsertByName(list, name, entry) {
  const idx = list.findIndex((item) => item.$?.["android:name"] === name);
  if (idx === -1) {
    list.push(entry);
  } else {
    list[idx] = entry;
  }
}

function withSpineSystemHooks(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest["uses-permission"] = manifest["uses-permission"] || [];
    upsertByName(manifest["uses-permission"], "android.permission.REQUEST_INSTALL_PACKAGES", {
      $: { "android:name": "android.permission.REQUEST_INSTALL_PACKAGES" },
    });

    const app = manifest.application?.[0];
    if (!app) return cfg;

    app.service = app.service || [];
    app.activity = app.activity || [];

    upsertByName(app.service, "com.spine.systemhooks.SpineAutofillService", {
      $: {
        "android:name": "com.spine.systemhooks.SpineAutofillService",
        "android:label": "Spine Vault Autofill",
        "android:permission": "android.permission.BIND_AUTOFILL_SERVICE",
        "android:exported": "true",
      },
      "intent-filter": [
        {
          action: [{ $: { "android:name": "android.service.autofill.AutofillService" } }],
        },
      ],
      "meta-data": [
        {
          $: {
            "android:name": "android.autofill",
            "android:resource": "@xml/spine_autofill_service",
          },
        },
      ],
    });

    const tiles = [
      ["com.spine.systemhooks.SpineFocusTileService", "Spine Focus"],
      ["com.spine.systemhooks.SpineWaterTileService", "+250 ml Water"],
      ["com.spine.systemhooks.SpineCaptureTileService", "Spine Capture"],
      ["com.spine.systemhooks.SpineExpenseTileService", "Quick Expense"],
      ["com.spine.systemhooks.SpineJarvisTileService", "Spine Cortex"],
    ];

    for (const [name, label] of tiles) {
      upsertByName(app.service, name, {
        $: {
          "android:name": name,
          "android:label": label,
          "android:icon": "@mipmap/ic_launcher",
          "android:permission": "android.permission.BIND_QUICK_SETTINGS_TILE",
          "android:exported": "true",
        },
        "intent-filter": [
          {
            action: [{ $: { "android:name": "android.service.quicksettings.action.QS_TILE" } }],
          },
        ],
      });
    }

    upsertByName(app.activity, "com.spine.systemhooks.SpineShareReceiverActivity", {
      $: {
        "android:name": "com.spine.systemhooks.SpineShareReceiverActivity",
        "android:label": "Save to Spine",
        "android:exported": "true",
        "android:theme": "@android:style/Theme.Translucent.NoTitleBar",
      },
      "intent-filter": [
        {
          action: [{ $: { "android:name": "android.intent.action.SEND" } }],
          category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
          data: [{ $: { "android:mimeType": "text/plain" } }],
        },
        {
          action: [{ $: { "android:name": "android.intent.action.SEND" } }],
          category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
          data: [{ $: { "android:mimeType": "image/*" } }],
        },
        {
          action: [{ $: { "android:name": "android.intent.action.PROCESS_TEXT" } }],
          category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
          data: [{ $: { "android:mimeType": "text/plain" } }],
        },
      ],
    });

    manifest.queries = manifest.queries || [{}];
    const queryBlock = manifest.queries[0] || {};
    queryBlock.intent = queryBlock.intent || [];
    for (const actionName of [
      "android.speech.RecognitionService",
      "android.intent.action.TTS_SERVICE",
    ]) {
      const exists = queryBlock.intent.some(
        (item) => item?.action?.[0]?.$?.["android:name"] === actionName,
      );
      if (!exists) {
        queryBlock.intent.push({
          action: [{ $: { "android:name": actionName } }],
        });
      }
    }
    manifest.queries[0] = queryBlock;

    return cfg;
  });
}

module.exports = withSpineSystemHooks;
