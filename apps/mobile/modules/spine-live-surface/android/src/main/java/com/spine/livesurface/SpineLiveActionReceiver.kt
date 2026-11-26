package com.spine.livesurface

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri

class SpineLiveActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.getStringExtra("action") ?: return
    val entityId = intent.getStringExtra("entityId") ?: ""
    val uri = Uri.Builder()
      .scheme("spine")
      .authority("live-action")
      .appendQueryParameter("action", action)
      .appendQueryParameter("id", entityId)
      .build()
    val launch = Intent(Intent.ACTION_VIEW, uri).apply {
      setPackage(context.packageName)
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    try {
      context.startActivity(launch)
    } catch (_: Throwable) {
    }
  }
}
