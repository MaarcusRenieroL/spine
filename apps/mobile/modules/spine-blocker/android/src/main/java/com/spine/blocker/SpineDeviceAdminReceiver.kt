package com.spine.blocker

import android.app.admin.DeviceAdminReceiver
import android.content.Context
import android.content.Intent

class SpineDeviceAdminReceiver : DeviceAdminReceiver() {
  override fun onDisableRequested(context: Context, intent: Intent): CharSequence {
    val policy = BlockerPolicyStore.loadPolicy(context)
    val lockUntil = policy.antiTamperLockUntilMs
    if (lockUntil != null && System.currentTimeMillis() < lockUntil) {
      return "Spine Anti-Tamper Lock is active. Wait for the cooldown to expire before disabling protection."
    }
    return "Disabling Spine Device Admin removes anti-tamper protection."
  }
}
