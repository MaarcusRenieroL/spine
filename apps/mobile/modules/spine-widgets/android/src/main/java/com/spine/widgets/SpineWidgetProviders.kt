package com.spine.widgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

abstract class BaseSpineWidgetProvider : AppWidgetProvider() {
  abstract fun render(context: Context, snapshot: WidgetSnapshotData): RemoteViews

  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray,
  ) {
    val snapshot = SpineWidgetStore.load(context)
    for (widgetId in appWidgetIds) {
      appWidgetManager.updateAppWidget(widgetId, render(context, snapshot))
    }
  }

  protected fun deepLinkPi(context: Context, url: String, requestCode: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
      setPackage(context.packageName)
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    return PendingIntent.getActivity(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }
}

class TodayHabitsWidgetProvider : BaseSpineWidgetProvider() {
  override fun render(context: Context, snapshot: WidgetSnapshotData): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.spine_widget_today_habits)
    val total = snapshot.habitsTotal.coerceAtLeast(0)
    val done = snapshot.habitsDone.coerceAtLeast(0)
    val pct = if (total > 0) ((done * 100) / total).coerceIn(0, 100) else 0

    views.setTextViewText(R.id.widget_kicker, "TODAY • HABITS")
    views.setTextViewText(R.id.widget_badge, "$pct% done")
    views.setTextViewText(R.id.widget_title, "$done/$total Habits")
    views.setProgressBar(R.id.widget_progress, 100, pct, false)
    views.setTextViewText(
      R.id.widget_subtitle,
      "${snapshot.openTasksCount} open ${if (snapshot.openTasksCount == 1) "task" else "tasks"} today",
    )

    val nextId = snapshot.nextHabitId
    val primaryLink = if (nextId != null) {
      "spine://quick-action?kind=habit-checkin&id=$nextId"
    } else {
      "spine://modules/habits"
    }
    val primaryLabel = if (snapshot.nextHabitTitle != null) {
      "✓ ${snapshot.nextHabitTitle}"
    } else {
      "All Done"
    }
    views.setTextViewText(R.id.widget_action_primary, primaryLabel)
    views.setTextViewText(R.id.widget_action_secondary, "Tasks (${snapshot.openTasksCount})")

    views.setOnClickPendingIntent(
      R.id.widget_root,
      deepLinkPi(context, "spine://modules/habits", 1100),
    )
    views.setOnClickPendingIntent(
      R.id.widget_action_primary,
      deepLinkPi(context, primaryLink, 1101),
    )
    views.setOnClickPendingIntent(
      R.id.widget_action_secondary,
      deepLinkPi(context, "spine://modules/tasks", 1102),
    )
    return views
  }
}

class HydrationFinanceWidgetProvider : BaseSpineWidgetProvider() {
  override fun render(context: Context, snapshot: WidgetSnapshotData): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.spine_widget_hydration_finance)
    val target = snapshot.hydrationTargetMl.coerceAtLeast(1)
    val ml = snapshot.hydrationMl.coerceAtLeast(0)
    val pct = ((ml * 100) / target).coerceIn(0, 100)

    views.setTextViewText(R.id.widget_kicker, "HEALTH • BUDGET")
    views.setTextViewText(R.id.widget_badge, snapshot.financeStatusLabel)
    views.setTextViewText(R.id.widget_title, "$ml / $target ml")
    views.setProgressBar(R.id.widget_progress, 100, pct, false)
    views.setTextViewText(
      R.id.widget_subtitle,
      "${snapshot.caloriesConsumed} / ${snapshot.caloriesTarget} kcal",
    )

    views.setOnClickPendingIntent(
      R.id.widget_root,
      deepLinkPi(context, "spine://modules/health", 1200),
    )
    views.setOnClickPendingIntent(
      R.id.widget_action_primary,
      deepLinkPi(context, "spine://quick-action?kind=water&ml=250", 1201),
    )
    views.setOnClickPendingIntent(
      R.id.widget_action_secondary,
      deepLinkPi(context, "spine://quick-action?kind=water&ml=500", 1202),
    )
    return views
  }
}

class FocusGraceWidgetProvider : BaseSpineWidgetProvider() {
  override fun render(context: Context, snapshot: WidgetSnapshotData): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.spine_widget_focus_grace)
    val active = snapshot.activeFocusLabel != null

    views.setTextViewText(R.id.widget_kicker, "FOCUS • BLOCKER")
    views.setTextViewText(R.id.widget_badge, if (active) "Active" else "Ready")
    views.setTextViewText(R.id.widget_title, snapshot.activeFocusLabel ?: "Deep Focus")
    views.setTextViewText(
      R.id.widget_subtitle,
      "${snapshot.weeklyGraceRemainingMins}m weekly grace left",
    )
    views.setTextViewText(R.id.widget_action_primary, if (active) "Open Timer" else "Start 25m")

    views.setOnClickPendingIntent(
      R.id.widget_root,
      deepLinkPi(context, "spine://modules/focus", 1300),
    )
    views.setOnClickPendingIntent(
      R.id.widget_action_primary,
      deepLinkPi(
        context,
        if (active) "spine://modules/focus" else "spine://quick-action?kind=focus",
        1301,
      ),
    )
    views.setOnClickPendingIntent(
      R.id.widget_action_secondary,
      deepLinkPi(context, "spine://modules/focus", 1302),
    )
    return views
  }
}

class QuickCaptureWidgetProvider : BaseSpineWidgetProvider() {
  override fun render(context: Context, snapshot: WidgetSnapshotData): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.spine_widget_quick_capture)

    views.setTextViewText(R.id.widget_kicker, "UNIVERSAL INBOX")
    views.setTextViewText(R.id.widget_badge, "${snapshot.openTasksCount} open")
    views.setTextViewText(R.id.widget_title, "Quick Capture")
    views.setTextViewText(R.id.widget_subtitle, "Capture a thought, task, or water")

    views.setOnClickPendingIntent(
      R.id.widget_root,
      deepLinkPi(context, "spine://inbox", 1400),
    )
    views.setOnClickPendingIntent(
      R.id.widget_action_primary,
      deepLinkPi(context, "spine://quick-action?kind=capture", 1401),
    )
    views.setOnClickPendingIntent(
      R.id.widget_action_secondary,
      deepLinkPi(context, "spine://modules/tasks", 1402),
    )
    views.setOnClickPendingIntent(
      R.id.widget_action_tertiary,
      deepLinkPi(context, "spine://quick-action?kind=water&ml=250", 1403),
    )
    return views
  }
}
