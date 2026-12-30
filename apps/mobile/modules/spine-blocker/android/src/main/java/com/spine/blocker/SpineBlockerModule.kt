package com.spine.blocker

import android.app.Activity
import android.app.AppOpsManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SpineBlockerModule : Module() {
  companion object {
    private const val REQ_VPN_PREPARE = 41001
    private const val REQ_DEVICE_ADMIN = 41002
  }

  override fun definition() = ModuleDefinition {
    Name("SpineBlocker")

    OnActivityResult { _, payload ->
      val context = appContext.reactContext ?: return@OnActivityResult
      if (payload.requestCode == REQ_VPN_PREPARE && payload.resultCode == Activity.RESULT_OK) {
        val intent = Intent(context, SpineDnsVpnService::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.startForegroundService(intent)
        } else {
          context.startService(intent)
        }
      }
    }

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

    AsyncFunction("openAppDetailsSettings") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      val intent = Intent(
        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
        Uri.parse("package:${context.packageName}"),
      ).apply {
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
      }
      val activity = appContext.currentActivity
      if (activity != null) {
        activity.startActivityForResult(intent, REQ_DEVICE_ADMIN)
      } else {
        intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK
        context.startActivity(intent)
      }
      true
    }

    AsyncFunction("startDnsVpn") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      val prepareIntent = VpnService.prepare(context)
      if (prepareIntent != null) {
        val activity = appContext.currentActivity
        if (activity != null) {
          activity.startActivityForResult(prepareIntent, REQ_VPN_PREPARE)
        } else {
          prepareIntent.flags = Intent.FLAG_ACTIVITY_NEW_TASK
          context.startActivity(prepareIntent)
        }
        return@AsyncFunction false
      }
      val intent = Intent(context, SpineDnsVpnService::class.java)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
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
      SpineBlockerAccessibilityService.instance?.onPolicyUpdated()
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

    Function("getInstalledApps") {
      val context = appContext.reactContext ?: return@Function emptyList<Map<String, String>>()
      val pm = context.packageManager
      val launchIntent = Intent(Intent.ACTION_MAIN).apply {
        addCategory(Intent.CATEGORY_LAUNCHER)
      }
      val resolved = pm.queryIntentActivities(launchIntent, 0)
      val seen = HashSet<String>()
      val items = mutableListOf<Map<String, String>>()
      for (info in resolved) {
        val pkg = info.activityInfo?.packageName?.trim()?.lowercase() ?: continue
        if (pkg.isEmpty() || pkg == context.packageName.lowercase()) continue
        if (BlockerPolicyStore.isEmergencySafetyWhitelisted(pkg)) continue
        if (!seen.add(pkg)) continue
        val label = info.loadLabel(pm).toString().trim().ifEmpty { pkg }
        items.add(mapOf("packageName" to pkg, "label" to label))
      }
      items.sortBy { (it["label"] ?: "").lowercase() }
      items
    }
  }

  private fun isAccessibilityEnabled(context: Context): Boolean {
    if (SpineBlockerAccessibilityService.instance != null) return true
    val target = ComponentName(context, SpineBlockerAccessibilityService::class.java)
    val enabled = Settings.Secure.getString(
      context.contentResolver,
      Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
    ) ?: return false
    return enabled.split(':').any { entry ->
      val parsed = ComponentName.unflattenFromString(entry.trim())
      parsed == target || entry.equals("${context.packageName}/${SpineBlockerAccessibilityService::class.java.name}", ignoreCase = true)
    }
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
