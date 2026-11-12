package com.spine.widgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

abstract class BaseSpineWidgetProvider : AppWidgetProvider() {
  protected abstract fun render(context: Context, snapshot: WidgetSnapshotData): RemoteViews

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

  protected fun buildCard(
    context: Context,
    kicker: String,
    title: String,
    subtitle: String,
    actionLabel: String,
    actionDeepLink: String,
    cardDeepLink: String,
    requestCodeBase: Int,
  ): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.spine_widget_card)
    views.setTextViewText(R.id.widget_kicker, kicker)
    views.setTextViewText(R.id.widget_title, title)
    views.setTextViewText(R.id.widget_subtitle, subtitle)
    views.setTextViewText(R.id.widget_action_btn, actionLabel)
    views.setOnClickPendingIntent(R.id.widget_root, deepLinkPi(context, cardDeepLink, requestCodeBase))
    views.setOnClickPendingIntent(
      R.id.widget_action_btn,
      deepLinkPi(context, actionDeepLink, requestCodeBase + 1),
    )
    return views
  }

  private fun deepLinkPi(context: Context, url: String, requestCode: Int): PendingIntent {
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
    val nextId = snapshot.nextHabitId
    val actionLink = if (nextId != null) {
      "spine://quick-action?kind=habit-checkin&id=$nextId"
    } else {
      "spine://modules/habits"
    }
    val actionLabel = if (snapshot.nextHabitTitle != null) "Check ${snapshot.nextHabitTitle}" else "Open Habits"
    return buildCard(
      context = context,
      kicker = "TODAY • HABITS",
      title = "${snapshot.habitsDone}/${snapshot.habitsTotal} Habits",
      subtitle = "${snapshot.openTasksCount} open tasks today",
      actionLabel = actionLabel,
      actionDeepLink = actionLink,
      cardDeepLink = "spine://modules/habits",
      requestCodeBase = 1100,
    )
  }
}

class HydrationFinanceWidgetProvider : BaseSpineWidgetProvider() {
  override fun render(context: Context, snapshot: WidgetSnapshotData): RemoteViews {
    return buildCard(
      context = context,
      kicker = "HEALTH • BUDGET",
      title = "${snapshot.hydrationMl}/${snapshot.hydrationTargetMl} ml",
      subtitle = "${snapshot.caloriesConsumed}/${snapshot.caloriesTarget} kcal • ${snapshot.financeStatusLabel}",
      actionLabel = "+250 ml",
      actionDeepLink = "spine://quick-action?kind=water&ml=250",
      cardDeepLink = "spine://modules/health",
      requestCodeBase = 1200,
    )
  }
}

class FocusGraceWidgetProvider : BaseSpineWidgetProvider() {
  override fun render(context: Context, snapshot: WidgetSnapshotData): RemoteViews {
    val title = snapshot.activeFocusLabel ?: "Ready to Focus"
    return buildCard(
      context = context,
      kicker = "FOCUS • GRACE",
      title = title,
      subtitle = "${snapshot.weeklyGraceRemainingMins}m weekly grace left",
      actionLabel = if (snapshot.activeFocusLabel != null) "Open Focus" else "Start 25m",
      actionDeepLink = "spine://quick-action?kind=focus",
      cardDeepLink = "spine://modules/focus",
      requestCodeBase = 1300,
    )
  }
}

class QuickCaptureWidgetProvider : BaseSpineWidgetProvider() {
  override fun render(context: Context, snapshot: WidgetSnapshotData): RemoteViews {
    return buildCard(
      context = context,
      kicker = "UNIVERSAL INBOX",
      title = "Quick Capture",
      subtitle = "${snapshot.openTasksCount} tasks • Tap to capture",
      actionLabel = "+ Capture",
      actionDeepLink = "spine://quick-action?kind=capture",
      cardDeepLink = "spine://modules/inbox",
      requestCodeBase = 1400,
    )
  }
}
