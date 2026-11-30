package com.spine.livesurface

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SpineLiveSurfaceModule : Module() {
  companion object {
    const val CHANNEL_ID = "spine-live-surface"
    const val NOTIFICATION_ID = 7701
  }

  override fun definition() = ModuleDefinition {
    Name("SpineLiveSurface")

    Function("isSupported") {
      true
    }

    AsyncFunction("startOrUpdate") { payload: Map<String, Any?> ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      ensureChannel(manager)

      val kind = (payload["kind"] as? String) ?: "FOCUS"
      val entityId = (payload["id"] as? String) ?: ""
      val title = (payload["title"] as? String) ?: "Spine"
      val subtitle = (payload["subtitle"] as? String) ?: ""
      val isPaused = (payload["isPaused"] as? Boolean) ?: false
      val endsAtMs = (payload["endsAtMs"] as? Number)?.toLong()
      val progress = ((payload["progress"] as? Number)?.toDouble() ?: 0.0).coerceIn(0.0, 1.0)
      val deepLink = (payload["deepLink"] as? String) ?: "spine://modules/focus"

      val isHardBlock = kind == "HARD_BLOCK"
      val isGymRest = kind == "GYM_REST"
      val accentColor = if (isHardBlock) Color.parseColor("#EF4444") else Color.BLACK

      val openIntent = Intent(Intent.ACTION_VIEW, Uri.parse(deepLink)).apply {
        setPackage(context.packageName)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
      val contentPi = PendingIntent.getActivity(
        context,
        10,
        openIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )

      val builder = Notification.Builder(context, CHANNEL_ID)
        .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
        .setContentTitle(if (isHardBlock) "Action Gate: $title" else title)
        .setContentText(subtitle)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setColor(accentColor)
        .setColorized(isHardBlock)
        .setContentIntent(contentPi)

      if (!isHardBlock && endsAtMs != null && !isPaused) {
        builder.setWhen(endsAtMs)
        builder.setShowWhen(true)
        builder.setUsesChronometer(true)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
          builder.setChronometerCountDown(true)
        }
      }

      if (isHardBlock) {
        builder.addAction(
          Notification.Action.Builder(null, "Open Gate", contentPi).build(),
        )
      } else if (isGymRest) {
        val skipPi = actionPendingIntent(context, 13, "skip-rest", entityId)
        builder.addAction(
          Notification.Action.Builder(null, "Skip Rest", skipPi).build(),
        )
      } else {
        val toggleAction = if (isPaused) "resume" else "pause"
        val togglePi = actionPendingIntent(context, 11, toggleAction, entityId)
        val completePi = actionPendingIntent(context, 12, "complete", entityId)
        builder.addAction(
          Notification.Action.Builder(
            null,
            if (isPaused) "Resume" else "Pause",
            togglePi,
          ).build(),
        )
        builder.addAction(
          Notification.Action.Builder(null, "Complete", completePi).build(),
        )
      }

      // Android 16 (API 36+) Live Updates / OnePlus OxygenOS 16 Live Alerts
      if (Build.VERSION.SDK_INT >= 36) {
        try {
          val progressInt = (progress * 100).toInt().coerceIn(0, 100)
          val styleClass = Class.forName("android.app.Notification\$ProgressStyle")
          val style = styleClass.getDeclaredConstructor().newInstance()
          styleClass.getMethod("setProgress", Int::class.javaPrimitiveType).invoke(style, progressInt)
          styleClass.getMethod("setStyledByProgress", Boolean::class.javaPrimitiveType).invoke(style, true)
          builder.setStyle(style as Notification.Style)
          Notification.Builder::class.java
            .getMethod("setRequestPromotedOngoing", Boolean::class.javaPrimitiveType)
            .invoke(builder, true)
        } catch (_: Throwable) {
          builder.setProgress(100, (progress * 100).toInt(), false)
        }
      } else if (!isHardBlock) {
        builder.setProgress(100, (progress * 100).toInt(), false)
      }

      try {
        manager.notify(NOTIFICATION_ID, builder.build())
        true
      } catch (_: SecurityException) {
        false
      }
    }

    AsyncFunction("end") {
      val context = appContext.reactContext ?: return@AsyncFunction Unit
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.cancel(NOTIFICATION_ID)
      Unit
    }
  }

  private fun ensureChannel(manager: NotificationManager) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Spine Live Surface",
        NotificationManager.IMPORTANCE_LOW,
      ).apply {
        description = "Active Focus timers and Blocking Action Gates"
        setShowBadge(false)
      }
      manager.createNotificationChannel(channel)
    }
  }

  private fun actionPendingIntent(
    context: Context,
    requestCode: Int,
    action: String,
    entityId: String,
  ): PendingIntent {
    val uri = android.net.Uri.parse(
      "spine://live-action?action=${android.net.Uri.encode(action)}&id=${android.net.Uri.encode(entityId)}",
    )
    val intent = Intent(Intent.ACTION_VIEW, uri).apply {
      setPackage(context.packageName)
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    return PendingIntent.getActivity(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }
}
