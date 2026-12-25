package com.spine.blocker

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class SpineHardBlockAlarmReceiver : BroadcastReceiver() {
  companion object {
    const val ACTION_EVALUATE_HARD_BLOCK = "com.spine.blocker.ACTION_EVALUATE_HARD_BLOCK"
  }

  override fun onReceive(context: Context, intent: Intent?) {
    val policy = BlockerPolicyStore.loadPolicy(context)
    BlockerPolicyStore.scheduleNextHardBlockAlarm(context, policy)

    if (intent?.action != Intent.ACTION_BOOT_COMPLETED) {
      SpineBlockerAccessibilityService.instance?.enforceCurrentForegroundIfBlocked()
    }
  }
}
