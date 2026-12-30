package com.spine.blocker

import android.accessibilityservice.AccessibilityService
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import java.util.Calendar

class SpineBlockerAccessibilityService : AccessibilityService() {
  private val systemOverlay = SpineSystemOverlay()
  private var lastReelsBlockMs = 0L
  private var lastContentPolicyCheckMs = 0L
  private var lastOverlayLaunchMs = 0L
  private var lastForegroundPackage: String? = null

  override fun onServiceConnected() {
    super.onServiceConnected()
    instance = this
  }

  override fun onUnbind(intent: Intent?): Boolean {
    systemOverlay.dismiss()
    if (instance === this) instance = null
    return super.onUnbind(intent)
  }

  override fun onDestroy() {
    systemOverlay.dismiss()
    if (instance === this) instance = null
    super.onDestroy()
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null) return
    val pkg = event.packageName?.toString() ?: return
    val policy = BlockerPolicyStore.loadPolicy(this)

    when (event.eventType) {
      AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED -> {
        handleWindowStateChanged(pkg, event, policy)
      }
      AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED -> {
        handleReelsDetection(pkg, policy)
        val now = System.currentTimeMillis()
        if (now - lastContentPolicyCheckMs >= 2_000L) {
          lastContentPolicyCheckMs = now
          val activePkg = rootInActiveWindow?.packageName?.toString() ?: pkg
          enforcePackageIfBlocked(activePkg, policy)
        }
      }
      AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED -> {
        if (pkg == packageName || BlockerPolicyStore.isEmergencySafetyWhitelisted(pkg)) return
        val typed = event.text.joinToString(" ")
        if (BlockerPolicyStore.matchesNsfwKeyword(policy, typed)) {
          performGlobalAction(GLOBAL_ACTION_BACK)
          launchBlockOverlay("NSFW keyword blocked", "spine://modules/focus", policy, false)
        }
      }
    }
  }

  override fun onInterrupt() {
    // No-op
  }

  private fun handleWindowStateChanged(
    pkg: String,
    event: AccessibilityEvent,
    policy: NativeBlockerPolicy,
  ) {
    // Allow Spine's own MainActivity and dismiss any active system shield
    if (pkg.equals(packageName, ignoreCase = true)) {
      val cls = event.className?.toString() ?: ""
      if (cls.contains("MainActivity")) {
        systemOverlay.dismiss()
      }
      return
    }

    val lockdownNow = BlockerPolicyStore.isFullLockdownActive(policy)

    // Allow Settings unless full lockdown or anti-tamper lock is active
    if (pkg == "com.android.settings") {
      if (lockdownNow || policy.hardBlockActive) {
        lastForegroundPackage = pkg
        enforcePackageIfBlocked(pkg, policy)
        return
      }
      systemOverlay.dismiss()
      val lockUntil = policy.antiTamperLockUntilMs
      if (lockUntil != null && System.currentTimeMillis() < lockUntil) {
        val windowText = event.text.joinToString(" ").lowercase()
        if (windowText.contains("spine") || windowText.contains("accessibility") || windowText.contains("device admin")) {
          performGlobalAction(GLOBAL_ACTION_BACK)
          launchBlockOverlay("Anti-Tamper Lock Active", "spine://modules/focus", policy, false)
        }
      }
      return
    }

    if (pkg == "com.android.systemui" && (lockdownNow || policy.hardBlockActive)) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        performGlobalAction(GLOBAL_ACTION_DISMISS_NOTIFICATION_SHADE)
      }
      launchBlockOverlay(
        if (policy.hardBlockActive) (policy.hardBlockTitle ?: "Action Gate Active") else "Phone Lockdown Active",
        if (policy.hardBlockActive) (policy.hardBlockDeepLink ?: "spine://automations") else "spine://modules/focus?tab=shop",
        policy,
        lockdownNow,
      )
      return
    }

    if (BlockerPolicyStore.isEmergencySafetyWhitelisted(pkg)) {
      systemOverlay.dismiss()
      return
    }
    if (!lockdownNow && !policy.hardBlockActive && BlockerPolicyStore.isLauncherOrSystemPackage(pkg)) {
      if (pkg != "com.android.systemui") {
        systemOverlay.dismiss()
      }
      return
    }
    lastForegroundPackage = pkg
    enforcePackageIfBlocked(pkg, policy)
  }

  fun onPolicyUpdated() {
    val activePkg = rootInActiveWindow?.packageName?.toString() ?: lastForegroundPackage
    if (activePkg == null || activePkg.equals(packageName, ignoreCase = true) || BlockerPolicyStore.isEmergencySafetyWhitelisted(activePkg)) {
      systemOverlay.dismiss()
      return
    }
    val policy = BlockerPolicyStore.loadPolicy(this)
    val usedMins = queryTodayUsageMins(this, activePkg)
    val decision = BlockerPolicyStore.evaluatePackage(policy, activePkg, usedMins)
    if (!decision.blocked) {
      systemOverlay.dismiss()
    } else {
      val fallbackLink = if (policy.hardBlockActive) "spine://automations" else "spine://modules/focus?tab=shop"
      launchBlockOverlay(
        decision.reason ?: "Blocked by Spine",
        decision.deepLink ?: fallbackLink,
        policy,
        decision.isFullLockdown,
      )
    }
  }

  fun enforceCurrentForegroundIfBlocked() {
    val activePkg = rootInActiveWindow?.packageName?.toString() ?: lastForegroundPackage ?: return
    val policy = BlockerPolicyStore.loadPolicy(this)
    enforcePackageIfBlocked(activePkg, policy)
  }

  private fun enforcePackageIfBlocked(pkg: String, policy: NativeBlockerPolicy) {
    // Never block while Spine's own activity is active (e.g., IME/keyboard events during Emergency Override)
    val rootPkg = rootInActiveWindow?.packageName?.toString()
    if (!systemOverlay.isShowing() && rootPkg != null && rootPkg.equals(packageName, ignoreCase = true)) return
    if (BlockerPolicyStore.isEmergencySafetyWhitelisted(pkg)) return

    val usedMins = queryTodayUsageMins(this, pkg)
    val decision = BlockerPolicyStore.evaluatePackage(policy, pkg, usedMins)
    if (decision.blocked) {
      val fallbackLink = if (policy.hardBlockActive) "spine://automations" else "spine://modules/focus?tab=shop"
      launchBlockOverlay(
        decision.reason ?: "Blocked by Spine",
        decision.deepLink ?: fallbackLink,
        policy,
        decision.isFullLockdown,
      )
    }
  }

  private fun handleReelsDetection(pkg: String, policy: NativeBlockerPolicy) {
    if (!policy.reelsBlockerEnabled) return
    if (pkg != "com.google.android.youtube" && pkg != "com.instagram.android") return

    val now = System.currentTimeMillis()
    if (now - lastReelsBlockMs < 1_500L) return

    val root = rootInActiveWindow ?: return
    val isReelsFeed = containsReelsViewId(root, 0)
    if (isReelsFeed) {
      lastReelsBlockMs = now
      BlockerPolicyStore.incrementReelsBlocked(this)
      performGlobalAction(GLOBAL_ACTION_BACK)
    }
  }

  private fun containsReelsViewId(node: AccessibilityNodeInfo?, depth: Int): Boolean {
    if (node == null || depth > 12) return false
    val viewId = node.viewIdResourceName?.lowercase() ?: ""
    if (
      viewId.contains("reel_recycler") ||
      viewId.contains("clips_viewer_view_pager") ||
      viewId.contains("reel_player_page_container") ||
      viewId.contains("shorts_player")
    ) {
      return true
    }
    for (i in 0 until node.childCount) {
      if (containsReelsViewId(node.getChild(i), depth + 1)) return true
    }
    return false
  }

  private fun launchBlockOverlay(
    reason: String,
    deepLink: String,
    policy: NativeBlockerPolicy,
    isFullLockdown: Boolean,
  ) {
    val now = System.currentTimeMillis()
    if (now - lastOverlayLaunchMs < 800L) return
    lastOverlayLaunchMs = now

    val xpHudText = "LVL ${policy.level} ${policy.rankTitle.uppercase()} · ${policy.availableXp} XP BANK · ${policy.todayXp} XP TODAY"

    val shown = systemOverlay.show(
      context = this,
      reason = reason,
      deepLink = deepLink,
      xpHudText = xpHudText,
      isFullLockdown = isFullLockdown,
      onOpenSpine = { link ->
        systemOverlay.dismiss()
        val launchIntent = Intent(Intent.ACTION_VIEW, Uri.parse(link)).apply {
          setPackage(packageName)
          flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        try {
          startActivity(launchIntent)
        } catch (_: Throwable) {
          packageManager.getLaunchIntentForPackage(packageName)?.let { fallback ->
            fallback.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            startActivity(fallback)
          }
        }
      },
      onGoHome = {
        systemOverlay.dismiss()
        performGlobalAction(GLOBAL_ACTION_HOME)
      },
    )
    if (shown) return

    if (!isFullLockdown) {
      performGlobalAction(GLOBAL_ACTION_HOME)
    }
    val intent = Intent(this, SpineBlockingOverlayActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      putExtra(SpineBlockingOverlayActivity.EXTRA_REASON, reason)
      putExtra(SpineBlockingOverlayActivity.EXTRA_DEEP_LINK, deepLink)
      putExtra(SpineBlockingOverlayActivity.EXTRA_XP_HUD, xpHudText)
      putExtra(SpineBlockingOverlayActivity.EXTRA_IS_LOCKDOWN, isFullLockdown)
    }
    try {
      startActivity(intent)
    } catch (_: Throwable) {
      // Non-fatal fallback
    }
  }

  companion object {
    @Volatile
    var instance: SpineBlockerAccessibilityService? = null
      private set
    fun queryTodayUsageMins(context: Context, targetPkg: String): Int {
      return try {
        val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
          ?: return 0
        val cal = Calendar.getInstance().apply {
          set(Calendar.HOUR_OF_DAY, 0)
          set(Calendar.MINUTE, 0)
          set(Calendar.SECOND, 0)
          set(Calendar.MILLISECOND, 0)
        }
        val stats = usm.queryUsageStats(
          UsageStatsManager.INTERVAL_DAILY,
          cal.timeInMillis,
          System.currentTimeMillis(),
        ) ?: return 0
        val match = stats.firstOrNull { it.packageName.equals(targetPkg, ignoreCase = true) }
        ((match?.totalTimeInForeground ?: 0L) / 60_000L).toInt()
      } catch (_: Throwable) {
        0
      }
    }
  }
}
