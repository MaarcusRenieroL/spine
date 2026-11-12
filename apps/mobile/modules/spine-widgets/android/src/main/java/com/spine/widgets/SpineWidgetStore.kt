package com.spine.widgets

import android.content.Context
import org.json.JSONObject

data class WidgetSnapshotData(
  val openTasksCount: Int = 0,
  val habitsDone: Int = 0,
  val habitsTotal: Int = 0,
  val nextHabitId: String? = null,
  val nextHabitTitle: String? = null,
  val hydrationMl: Int = 0,
  val hydrationTargetMl: Int = 3000,
  val caloriesConsumed: Int = 0,
  val caloriesTarget: Int = 2200,
  val financeStatusLabel: String = "On Budget",
  val activeFocusLabel: String? = null,
  val weeklyGraceRemainingMins: Int = 0,
)

object SpineWidgetStore {
  private const val PREFS_NAME = "spine_widget_snapshot"
  private const val KEY_JSON = "snapshot_json"

  fun save(context: Context, map: Map<String, Any?>) {
    val json = JSONObject()
    for ((k, v) in map) {
      if (v != null) json.put(k, v)
    }
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_JSON, json.toString())
      .apply()
  }

  fun clear(context: Context) {
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .remove(KEY_JSON)
      .apply()
  }

  fun load(context: Context): WidgetSnapshotData {
    val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_JSON, null) ?: return WidgetSnapshotData()
    return try {
      val obj = JSONObject(raw)
      WidgetSnapshotData(
        openTasksCount = obj.optInt("openTasksCount", 0),
        habitsDone = obj.optInt("habitsDone", 0),
        habitsTotal = obj.optInt("habitsTotal", 0),
        nextHabitId = obj.optString("nextHabitId", "").takeIf { it.isNotEmpty() },
        nextHabitTitle = obj.optString("nextHabitTitle", "").takeIf { it.isNotEmpty() },
        hydrationMl = obj.optInt("hydrationMl", 0),
        hydrationTargetMl = obj.optInt("hydrationTargetMl", 3000),
        caloriesConsumed = obj.optInt("caloriesConsumed", 0),
        caloriesTarget = obj.optInt("caloriesTarget", 2200),
        financeStatusLabel = obj.optString("financeStatusLabel", "On Budget"),
        activeFocusLabel = obj.optString("activeFocusLabel", "").takeIf { it.isNotEmpty() },
        weeklyGraceRemainingMins = obj.optInt("weeklyGraceRemainingMins", 0),
      )
    } catch (_: Throwable) {
      WidgetSnapshotData()
    }
  }
}
