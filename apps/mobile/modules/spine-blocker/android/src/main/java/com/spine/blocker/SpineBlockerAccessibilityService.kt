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
    val usedMins = queryTodayUsageMins(this, pkg)
    val decision = BlockerPolicyStore.evaluatePackage(policy, pkg, usedMins)
    if (decision.blocked) {
      val link = if (policy.hardBlockActive) "spine://automations" else "spine://modules/focus"
      launchBlockOverlay(decision.reason ?: "Blocked by Spine", link)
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
    val intent = Intent(this, SpineBlockingOverlayActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      putExtra(SpineBlockingOverlayActivity.EXTRA_REASON, reason)
      putExtra(SpineBlockingOverlayActivity.EXTRA_DEEP_LINK, deepLink)
    }
    startActivity(intent)
  }

  companion object {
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
