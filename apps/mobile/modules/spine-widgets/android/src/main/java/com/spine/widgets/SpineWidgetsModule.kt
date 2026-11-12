package com.spine.widgets

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SpineWidgetsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SpineWidgets")

    Function("isSupported") {
      true
    }

    AsyncFunction("updateSnapshot") { snapshot: Map<String, Any?> ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      SpineWidgetStore.save(context, snapshot)
      refreshAllProviders(context)
      true
    }

    AsyncFunction("clearSnapshot") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      SpineWidgetStore.clear(context)
      refreshAllProviders(context)
      true
    }
  }

  private fun refreshAllProviders(context: Context) {
    val manager = AppWidgetManager.getInstance(context) ?: return
    val providers = listOf(
      TodayHabitsWidgetProvider::class.java,
      HydrationFinanceWidgetProvider::class.java,
      FocusGraceWidgetProvider::class.java,
      QuickCaptureWidgetProvider::class.java,
    )
    for (cls in providers) {
      val component = ComponentName(context, cls)
      val ids = manager.getAppWidgetIds(component)
      if (ids != null && ids.isNotEmpty()) {
        val intent = Intent(context, cls).apply {
          action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
          putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
        }
        context.sendBroadcast(intent)
      }
    }
  }
}
