package com.spine.widgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.widget.RemoteViews
import java.text.NumberFormat
import java.util.Locale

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

  protected fun formatInt(value: Int): String {
    return NumberFormat.getIntegerInstance(Locale.US).format(value.coerceAtLeast(0))
  }

  protected fun applyBadgeStyle(
    views: RemoteViews,
    badgeResId: Int,
    textColorHex: String,
  ) {
    views.setInt(R.id.widget_badge, "setBackgroundResource", badgeResId)
    views.setTextColor(R.id.widget_badge, Color.parseColor(textColorHex))
  }
}

class TodayHabitsWidgetProvider : BaseSpineWidgetProvider() {
  override fun render(context: Context, snapshot: WidgetSnapshotData): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.spine_widget_today_habits)
    val total = snapshot.habitsTotal.coerceAtLeast(0)
    val done = snapshot.habitsDone.coerceAtLeast(0)
    val pct = if (total > 0) ((done * 100) / total).coerceIn(0, 100) else 0
    val openTasks = snapshot.openTasksCount.coerceAtLeast(0)

    views.setTextViewText(R.id.widget_kicker, "TODAY • HABITS")
    views.setTextViewText(R.id.widget_badge, "$pct% DONE")
    if (total > 0 && done >= total) {
      applyBadgeStyle(views, R.drawable.spine_widget_badge_emerald, "#FF86EFAC")
    } else {
      applyBadgeStyle(views, R.drawable.spine_widget_badge, "#FFE4E4E7")
    }

    views.setTextViewText(R.id.widget_hero_value, done.toString())
    views.setTextViewText(R.id.widget_hero_denom, "/$total")
    views.setTextViewText(R.id.widget_stat_value, openTasks.toString())
    views.setTextViewText(
      R.id.widget_stat_label,
      if (openTasks == 1) "OPEN TASK" else "OPEN TASKS",
    )
    views.setProgressBar(R.id.widget_progress, 100, pct, false)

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
    views.setTextViewText(R.id.widget_action_secondary, "Tasks ($openTasks)")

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
    val cals = snapshot.caloriesConsumed.coerceAtLeast(0)
    val calTarget = snapshot.caloriesTarget.coerceAtLeast(1)

    views.setTextViewText(R.id.widget_kicker, "HYDRATION")
    views.setTextViewText(R.id.widget_badge, snapshot.financeStatusLabel)
    if (snapshot.financeStatusLabel.equals("On Budget", ignoreCase = true)) {
      applyBadgeStyle(views, R.drawable.spine_widget_badge_emerald, "#FF86EFAC")
    } else {
      applyBadgeStyle(views, R.drawable.spine_widget_badge_warn, "#FFFCA5A5")
    }

    views.setTextViewText(R.id.widget_hero_value, formatInt(ml))
    views.setTextViewText(R.id.widget_hero_denom, "/ ${formatInt(target)} ml")
    views.setTextViewText(R.id.widget_stat_value, formatInt(cals))
    views.setTextViewText(R.id.widget_stat_label, "OF ${formatInt(calTarget)} KCAL")
    views.setProgressBar(R.id.widget_progress, 100, pct, false)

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
    val graceMins = snapshot.weeklyGraceRemainingMins.coerceAtLeast(0)

    views.setTextViewText(R.id.widget_kicker, "FOCUS • BLOCKER")
    views.setImageViewResource(
      R.id.widget_status_dot,
      if (active) R.drawable.ic_spine_widget_dot_active else R.drawable.ic_spine_widget_dot_idle,
    )
    views.setTextViewText(R.id.widget_badge, if (active) "LIVE" else "READY")
    if (active) {
      applyBadgeStyle(views, R.drawable.spine_widget_badge_emerald, "#FF86EFAC")
    } else {
      applyBadgeStyle(views, R.drawable.spine_widget_badge, "#FFE4E4E7")
    }

    views.setTextViewText(R.id.widget_title, snapshot.activeFocusLabel ?: "Deep Focus")
    views.setTextViewText(
      R.id.widget_subtitle,
      if (active) "Session in progress" else "Tap to launch 25m sprint",
    )
    views.setTextViewText(R.id.widget_grace_value, "${graceMins}m")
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
    val openTasks = snapshot.openTasksCount.coerceAtLeast(0)

    views.setTextViewText(R.id.widget_kicker, "QUICK CAPTURE")
    views.setTextViewText(R.id.widget_badge, "$openTasks open")
    views.setTextViewText(R.id.widget_subtitle, "Universal Inbox • Tasks • Hydration")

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
