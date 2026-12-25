package com.spine.blocker

import android.accessibilityservice.AccessibilityService
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import java.util.Calendar

class SpineBlockerAccessibilityService : AccessibilityService() {
  private var lastReelsBlockMs = 0L
  private var lastContentPolicyCheckMs = 0L
  private var lastOverlayLaunchMs = 0L
  private var lastForegroundPackage: String? = null

  override fun onServiceConnected() {
    super.onServiceConnected()
    instance = this
  }

  override fun onUnbind(intent: Intent?): Boolean {
    if (instance === this) instance = null
    return super.onUnbind(intent)
  }

  override fun onDestroy() {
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
        if (pkg == packageName || BlockerPolicyStore.isSafetyWhitelisted(pkg)) return
        val typed = event.text?.joinToString(" ") ?: ""
        if (BlockerPolicyStore.matchesNsfwKeyword(policy, typed)) {
          performGlobalAction(GLOBAL_ACTION_BACK)
          launchBlockOverlay("NSFW keyword blocked", "spine://modules/focus")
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
    // Allow Settings unless anti-tamper lock is active and targeting Spine/Accessibility/Admin
    if (pkg == "com.android.settings") {
      val lockUntil = policy.antiTamperLockUntilMs
      if (lockUntil != null && System.currentTimeMillis() < lockUntil) {
        val windowText = event.text.joinToString(" ").lowercase()
        if (windowText.contains("spine") || windowText.contains("accessibility") || windowText.contains("device admin")) {
          performGlobalAction(GLOBAL_ACTION_BACK)
          launchBlockOverlay("Anti-Tamper Lock Active", "spine://modules/focus")
        }
      }
      return
    }

    if (BlockerPolicyStore.isSafetyWhitelisted(pkg)) return
    lastForegroundPackage = pkg
    enforcePackageIfBlocked(pkg, policy)
  }

  fun enforceCurrentForegroundIfBlocked() {
    val activePkg = rootInActiveWindow?.packageName?.toString() ?: lastForegroundPackage ?: return
    val policy = BlockerPolicyStore.loadPolicy(this)
    enforcePackageIfBlocked(activePkg, policy)
  }

  private fun enforcePackageIfBlocked(pkg: String, policy: NativeBlockerPolicy) {
    // Never block while Spine itself is the active window (e.g., IME/keyboard events during Emergency Override)
    val rootPkg = rootInActiveWindow?.packageName?.toString()
    if (rootPkg != null && rootPkg.equals(packageName, ignoreCase = true)) return
    if (BlockerPolicyStore.isSafetyWhitelisted(pkg)) return

    val usedMins = queryTodayUsageMins(this, pkg)
    val decision = BlockerPolicyStore.evaluatePackage(policy, pkg, usedMins)
    if (decision.blocked) {
      val fallbackLink = if (policy.hardBlockActive) "spine://automations" else "spine://modules/focus"
      launchBlockOverlay(decision.reason ?: "Blocked by Spine", decision.deepLink ?: fallbackLink)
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

  private fun launchBlockOverlay(reason: String, deepLink: String) {
    val now = System.currentTimeMillis()
    if (now - lastOverlayLaunchMs < 1_200L) return
    lastOverlayLaunchMs = now
    val intent = Intent(this, SpineBlockingOverlayActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      putExtra(SpineBlockingOverlayActivity.EXTRA_REASON, reason)
      putExtra(SpineBlockingOverlayActivity.EXTRA_DEEP_LINK, deepLink)
    }
    startActivity(intent)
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
