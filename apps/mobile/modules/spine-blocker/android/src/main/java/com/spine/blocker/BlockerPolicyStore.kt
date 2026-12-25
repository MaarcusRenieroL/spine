package com.spine.blocker

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

data class NativeAppLimit(
  val packageOrDomain: String,
  val dailyCapMins: Int,
)

data class NativeScheduledHardBlock(
  val id: String,
  val title: String,
  val triggerAtMs: Long,
  val deepLink: String,
)

data class NativeBlockerPolicy(
  val hardBlockActive: Boolean = false,
  val hardBlockTitle: String? = null,
  val hardBlockDeepLink: String? = null,
  val scheduledHardBlocks: List<NativeScheduledHardBlock> = emptyList(),
  val strictFocusActive: Boolean = false,
  val allowlistEnabled: Boolean = false,
  val allowedPackages: List<String> = emptyList(),
  val graceExhausted: Boolean = false,
  val earnToUnlockBlocked: Boolean = false,
  val appLimits: List<NativeAppLimit> = emptyList(),
  val reelsBlockerEnabled: Boolean = false,
  val nsfwBlockerEnabled: Boolean = false,
  val nsfwKeywords: List<String> = emptyList(),
  val blockedDomains: List<String> = emptyList(),
  val antiTamperLockUntilMs: Long? = null,
)

data class BlockDecision(
  val blocked: Boolean,
  val reason: String? = null,
  val deepLink: String? = null,
)

object BlockerPolicyStore {
  private const val PREFS_NAME = "spine_blocker_policy"
  private const val KEY_POLICY_JSON = "policy_json"
  private const val KEY_REELS_COUNT = "reels_blocked_count"
  private const val ALARM_REQUEST_CODE = 41099

  /**
   * Untouchable Safety Whitelist: Dialer, UPI/Banking, Maps, Camera, Emergency SOS,
   * Spine itself, and System UI can NEVER be blocked by any rule or mode.
   */
  val SAFETY_WHITELIST_PACKAGES = setOf(
    "com.spine.app",
    "com.android.systemui",
    "com.google.android.dialer",
    "com.android.dialer",
    "com.android.incallui",
    "com.oneplus.dialer",
    "com.google.android.apps.maps",
    "com.android.camera",
    "com.android.camera2",
    "com.oneplus.camera",
    "com.oplus.camera",
    "com.google.android.apps.nbu.paisa.user",
    "com.phonepe.app",
    "net.one97.paytm",
    "in.org.npci.upiapp",
    "com.android.emergency",
    "com.android.launcher",
    "com.android.launcher3",
    "com.google.android.apps.nexuslauncher",
    "net.oneplus.launcher",
    "com.oppo.launcher",
    "com.oplus.launcher",
    "com.sec.android.app.launcher",
    "com.miui.home",
    "com.android.packageinstaller",
    "com.google.android.packageinstaller",
    "com.android.vpndialogs",
    "com.android.permissioncontroller",
    "com.google.android.permissioncontroller",
    "com.oplus.securitypermission",
    "com.coloros.securitypermission",
  )

  fun isSafetyWhitelisted(packageName: String?): Boolean {
    val pkg = packageName?.trim()?.lowercase() ?: return true
    if (pkg.isEmpty()) return true
    return SAFETY_WHITELIST_PACKAGES.contains(pkg)
  }

  fun savePolicy(context: Context, map: Map<String, Any?>) {
    val json = JSONObject()
    for ((k, v) in map) {
      when (v) {
        null -> Unit
        is List<*> -> {
          val arr = JSONArray()
          for (item in v) {
            if (item is Map<*, *>) {
              val obj = JSONObject()
              for ((mk, mv) in item) {
                if (mk is String && mv != null) obj.put(mk, mv)
              }
              arr.put(obj)
            } else if (item != null) {
              arr.put(item)
            }
          }
          json.put(k, arr)
        }
        else -> json.put(k, v)
      }
    }
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_POLICY_JSON, json.toString())
      .apply()
    scheduleNextHardBlockAlarm(context, loadPolicy(context))
  }

  fun loadPolicy(context: Context): NativeBlockerPolicy {
    val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_POLICY_JSON, null) ?: return NativeBlockerPolicy()
    return try {
      val obj = JSONObject(raw)
      val allowed = mutableListOf<String>()
      obj.optJSONArray("allowedPackages")?.let { arr ->
        for (i in 0 until arr.length()) {
          arr.optString(i).takeIf { it.isNotBlank() }?.let { allowed.add(it.trim().lowercase()) }
        }
      }
      val limits = mutableListOf<NativeAppLimit>()
      obj.optJSONArray("appLimits")?.let { arr ->
        for (i in 0 until arr.length()) {
          val item = arr.optJSONObject(i) ?: continue
          val pkg = item.optString("packageOrDomain").trim().lowercase()
          val cap = item.optInt("dailyCapMins", 0)
          if (pkg.isNotEmpty() && cap > 0) limits.add(NativeAppLimit(pkg, cap))
        }
      }
      val keywords = mutableListOf<String>()
      obj.optJSONArray("nsfwKeywords")?.let { arr ->
        for (i in 0 until arr.length()) {
          arr.optString(i).takeIf { it.isNotBlank() }?.let { keywords.add(it.trim().lowercase()) }
        }
      }
      val domains = mutableListOf<String>()
      obj.optJSONArray("blockedDomains")?.let { arr ->
        for (i in 0 until arr.length()) {
          arr.optString(i).takeIf { it.isNotBlank() }?.let { domains.add(it.trim().lowercase()) }
        }
      }
      val lockUntil = if (obj.has("antiTamperLockUntilMs") && !obj.isNull("antiTamperLockUntilMs")) {
        obj.optLong("antiTamperLockUntilMs")
      } else {
        null
      }
      val scheduledHardBlocks = mutableListOf<NativeScheduledHardBlock>()
      obj.optJSONArray("scheduledHardBlocks")?.let { arr ->
        for (i in 0 until arr.length()) {
          val item = arr.optJSONObject(i) ?: continue
          val id = item.optString("id").trim()
          val title = item.optString("title").trim()
          val triggerAtMs = item.optLong("triggerAtMs", 0L)
          val deepLink = item.optString("deepLink", "spine://automations").trim()
            .ifEmpty { "spine://automations" }
          if (id.isNotEmpty() && title.isNotEmpty() && triggerAtMs > 0L) {
            scheduledHardBlocks.add(NativeScheduledHardBlock(id, title, triggerAtMs, deepLink))
          }
        }
      }

      NativeBlockerPolicy(
        hardBlockActive = obj.optBoolean("hardBlockActive", false),
        hardBlockTitle = obj.optString("hardBlockTitle", "").takeIf { it.isNotBlank() },
        hardBlockDeepLink = obj.optString("hardBlockDeepLink", "").takeIf { it.isNotBlank() },
        scheduledHardBlocks = scheduledHardBlocks,
        strictFocusActive = obj.optBoolean("strictFocusActive", false),
        allowlistEnabled = obj.optBoolean("allowlistEnabled", false),
        allowedPackages = allowed,
        graceExhausted = obj.optBoolean("graceExhausted", false),
        earnToUnlockBlocked = obj.optBoolean("earnToUnlockBlocked", false),
        appLimits = limits,
        reelsBlockerEnabled = obj.optBoolean("reelsBlockerEnabled", false),
        nsfwBlockerEnabled = obj.optBoolean("nsfwBlockerEnabled", false),
        nsfwKeywords = keywords,
        blockedDomains = domains,
        antiTamperLockUntilMs = lockUntil,
      )
    } catch (_: Throwable) {
      NativeBlockerPolicy()
    }
  }

  fun evaluatePackage(
    policy: NativeBlockerPolicy,
    packageName: String,
    usedTodayMins: Int,
    nowMs: Long = System.currentTimeMillis(),
  ): BlockDecision {
    if (isSafetyWhitelisted(packageName)) {
      return BlockDecision(blocked = false)
    }
    val pkg = packageName.trim().lowercase()

    if (policy.hardBlockActive) {
      val label = policy.hardBlockTitle ?: "Blocking Action Gate"
      return BlockDecision(
        blocked = true,
        reason = "Action Gate Active: $label",
        deepLink = policy.hardBlockDeepLink ?: "spine://automations",
      )
    }

    val dueScheduled = policy.scheduledHardBlocks
      .filter { nowMs >= it.triggerAtMs }
      .minByOrNull { it.triggerAtMs }
    if (dueScheduled != null) {
      return BlockDecision(
        blocked = true,
        reason = "Action Gate Active: ${dueScheduled.title}",
        deepLink = dueScheduled.deepLink,
      )
    }

    val isExplicitlyAllowed = policy.allowedPackages.contains(pkg)
    if (policy.strictFocusActive && !isExplicitlyAllowed) {
      return BlockDecision(
        blocked = true,
        reason = "Strict Focus Mode Active",
        deepLink = "spine://modules/focus",
      )
    }

    if (policy.allowlistEnabled && !isExplicitlyAllowed) {
      if (policy.earnToUnlockBlocked) {
        return BlockDecision(
          blocked = true,
          reason = "Complete daily habits to unlock apps",
          deepLink = "spine://modules/habits",
        )
      }
      if (policy.graceExhausted) {
        return BlockDecision(
          blocked = true,
          reason = "Weekly Grace Allowance exhausted",
          deepLink = "spine://modules/focus",
        )
      }
    }

    val limit = policy.appLimits.firstOrNull { it.packageOrDomain == pkg }
    if (limit != null && usedTodayMins >= limit.dailyCapMins) {
      return BlockDecision(
        blocked = true,
        reason = "Daily limit (${limit.dailyCapMins}m) reached",
        deepLink = "spine://modules/focus",
      )
    }

    return BlockDecision(blocked = false)
  }

  fun scheduleNextHardBlockAlarm(
    context: Context,
    policy: NativeBlockerPolicy,
    nowMs: Long = System.currentTimeMillis(),
  ) {
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val intent = Intent(context, SpineHardBlockAlarmReceiver::class.java).apply {
      action = SpineHardBlockAlarmReceiver.ACTION_EVALUATE_HARD_BLOCK
    }
    val pending = PendingIntent.getBroadcast(
      context,
      ALARM_REQUEST_CODE,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    alarmManager.cancel(pending)

    val nextTriggerMs = policy.scheduledHardBlocks
      .map { it.triggerAtMs }
      .filter { it > nowMs }
      .minOrNull() ?: return

    try {
      val canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms()
      if (canExact) {
        alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextTriggerMs, pending)
      } else {
        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextTriggerMs, pending)
      }
    } catch (_: SecurityException) {
      try {
        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextTriggerMs, pending)
      } catch (_: Throwable) {
        // Ignore if OEM rejects background alarm scheduling
      }
    } catch (_: Throwable) {
      // Non-fatal
    }
  }

  fun matchesNsfwKeyword(policy: NativeBlockerPolicy, text: String?): Boolean {
    if (!policy.nsfwBlockerEnabled || text.isNullOrBlank()) return false
    val lower = text.lowercase()
    return policy.nsfwKeywords.any { kw -> kw.length >= 2 && lower.contains(kw) }
  }

  fun matchesBlockedDomain(policy: NativeBlockerPolicy, domain: String?): Boolean {
    if (!policy.nsfwBlockerEnabled || domain.isNullOrBlank()) return false
    val normalized = domain.trim().lowercase().trimEnd('.')
    return policy.blockedDomains.any { blocked ->
      normalized == blocked || normalized.endsWith(".$blocked")
    }
  }

  fun incrementReelsBlocked(context: Context): Int {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val next = prefs.getInt(KEY_REELS_COUNT, 0) + 1
    prefs.edit().putInt(KEY_REELS_COUNT, next).apply()
    return next
  }

  fun getReelsBlockedCount(context: Context): Int {
    return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getInt(KEY_REELS_COUNT, 0)
  }
}
