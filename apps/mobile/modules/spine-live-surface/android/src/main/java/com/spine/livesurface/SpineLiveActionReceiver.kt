package com.spine.livesurface

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri

class SpineLiveActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.getStringExtra("action") ?: return
    val entityId = intent.getStringExtra("entityId") ?: ""
    val uri = Uri.parse("spine://live-action?action=$action&id=$entityId")
    val launch = Intent(Intent.ACTION_VIEW, uri).apply {
      setPackage(context.packageName)
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    context.startActivity(launch)
  }
}
