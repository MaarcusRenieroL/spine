const { withAndroidManifest } = require("expo/config-plugins");

function upsertReceiver(list, name, entry) {
  const idx = list.findIndex((item) => item.$?.["android:name"] === name);
  if (idx === -1) {
    list.push(entry);
  } else {
    list[idx] = entry;
  }
}

function withSpineWidgets(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (!app) return cfg;

    app.receiver = app.receiver || [];

    const providers = [
      [
        "com.spine.widgets.TodayHabitsWidgetProvider",
        "Spine Today & Habits",
        "@xml/spine_widget_today_habits",
      ],
      [
        "com.spine.widgets.HydrationFinanceWidgetProvider",
        "Spine Hydration & Budget",
        "@xml/spine_widget_hydration_finance",
      ],
      [
        "com.spine.widgets.FocusGraceWidgetProvider",
        "Spine Focus & Grace",
        "@xml/spine_widget_focus_grace",
      ],
      [
        "com.spine.widgets.QuickCaptureWidgetProvider",
        "Spine Quick Capture",
        "@xml/spine_widget_quick_capture",
      ],
    ];

    for (const [name, label, resource] of providers) {
      upsertReceiver(app.receiver, name, {
        $: {
          "android:name": name,
          "android:label": label,
          "android:exported": "true",
        },
        "intent-filter": [
          {
            action: [{ $: { "android:name": "android.appwidget.action.APPWIDGET_UPDATE" } }],
          },
        ],
        "meta-data": [
          {
            $: {
              "android:name": "android.appwidget.provider",
              "android:resource": resource,
            },
          },
        ],
      });
    }

    return cfg;
  });
}

module.exports = withSpineWidgets;
