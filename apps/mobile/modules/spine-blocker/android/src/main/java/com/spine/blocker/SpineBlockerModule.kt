package com.spine.blocker

import android.app.AppOpsManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.net.VpnService
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SpineBlockerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SpineBlocker")

    Function("isSupported") {
      true
    }

    Function("getPermissionsStatus") {
      val context = appContext.reactContext ?: return@Function mapOf(
        "supported" to false,
        "accessibilityEnabled" to false,
        "overlayEnabled" to false,
        "usageStatsEnabled" to false,
        "deviceAdminEnabled" to false,
        "dnsVpnActive" to false,
      )
      mapOf(
        "supported" to true,
        "accessibilityEnabled" to isAccessibilityEnabled(context),
        "overlayEnabled" to Settings.canDrawOverlays(context),
        "usageStatsEnabled" to isUsageStatsEnabled(context),
        "deviceAdminEnabled" to isDeviceAdminEnabled(context),
        "dnsVpnActive" to SpineDnsVpnService.isRunning,
      )
    }

    AsyncFunction("openAccessibilitySettings") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      context.startActivity(intent)
      true
    }

    AsyncFunction("openOverlaySettings") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      val intent = Intent(
        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
        Uri.parse("package:${context.packageName}"),
      ).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      context.startActivity(intent)
      true
    }

    AsyncFunction("openUsageAccessSettings") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      context.startActivity(intent)
      true
    }

    AsyncFunction("requestDeviceAdmin") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      val component = ComponentName(context, SpineDeviceAdminReceiver::class.java)
      val intent = Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
        putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, component)
        putExtra(
          DevicePolicyManager.EXTRA_ADD_EXPLANATION,
          "Prevents impulsive removal of Spine's blocker rules during an active anti-tamper lock.",
        )
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      context.startActivity(intent)
      true
    }

    AsyncFunction("startDnsVpn") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      val prepareIntent = VpnService.prepare(context)
      if (prepareIntent != null) {
        prepareIntent.flags = Intent.FLAG_ACTIVITY_NEW_TASK
        context.startActivity(prepareIntent)
        return@AsyncFunction false
      }
      val intent = Intent(context, SpineDnsVpnService::class.java)
      context.startService(intent)
      true
    }

    AsyncFunction("stopDnsVpn") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      val intent = Intent(context, SpineDnsVpnService::class.java).apply {
        action = SpineDnsVpnService.ACTION_STOP
      }
      context.startService(intent)
      true
    }

    AsyncFunction("syncPolicy") { policy: Map<String, Any?> ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      BlockerPolicyStore.savePolicy(context, policy)
      true
    }

    Function("getNativeReelsBlockedCount") {
      val context = appContext.reactContext ?: return@Function 0
      BlockerPolicyStore.getReelsBlockedCount(context)
    }

    Function("getAppUsageTodayMins") { packageName: String ->
      val context = appContext.reactContext ?: return@Function 0
      SpineBlockerAccessibilityService.queryTodayUsageMins(context, packageName)
    }
  }

  private fun isAccessibilityEnabled(context: Context): Boolean {
    val expected = "${context.packageName}/${SpineBlockerAccessibilityService::class.java.name}"
    val enabled = Settings.Secure.getString(
      context.contentResolver,
      Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
    ) ?: return false
    return enabled.split(':').any { it.equals(expected, ignoreCase = true) }
  }

  private fun isUsageStatsEnabled(context: Context): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return false
    @Suppress("DEPRECATION")
    val mode = appOps.checkOpNoThrow(
      AppOpsManager.OPSTR_GET_USAGE_STATS,
      Process.myUid(),
      context.packageName,
    )
    return mode == AppOpsManager.MODE_ALLOWED
  }

  private fun isDeviceAdminEnabled(context: Context): Boolean {
    val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
      ?: return false
    return dpm.isAdminActive(ComponentName(context, SpineDeviceAdminReceiver::class.java))
  }
}
