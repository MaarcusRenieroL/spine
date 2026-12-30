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

data class NativeUnlockPass(
  val packageName: String,
  val appLabel: String,
  val expiresAtMs: Long,
)

data class NativeBlockerPolicy(
  val hardBlockActive: Boolean = false,
  val hardBlockTitle: String? = null,
  val hardBlockDeepLink: String? = null,
  val scheduledHardBlocks: List<NativeScheduledHardBlock> = emptyList(),
  val fullPhoneLockdown: Boolean = false,
  val lockdownUntilMs: Long? = null,
  val lockdownScheduleStartHHMM: String? = null,
  val lockdownScheduleEndHHMM: String? = null,
  val activeUnlockPasses: List<NativeUnlockPass> = emptyList(),
  val availableXp: Int = 0,
  val todayXp: Int = 0,
  val level: Int = 1,
  val rankTitle: String = "Initiate",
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
  val isFullLockdown: Boolean = false,
)

object BlockerPolicyStore {
  private const val PREFS_NAME = "spine_blocker_policy"
  private const val KEY_POLICY_JSON = "policy_json"
  private const val KEY_REELS_COUNT = "reels_blocked_count"
  private const val ALARM_REQUEST_CODE = 41099

  /**
   * Emergency Safety Whitelist: Dialer, UPI/Banking, Maps, Camera, Emergency SOS,
   * Spine itself, and critical OS permission/VPN dialogs can NEVER be blocked,
   * even in Full-Phone Lockdown.
   */
  val EMERGENCY_SAFETY_PACKAGES = setOf(
    "com.spine.app",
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
    "com.android.vpndialogs",
    "com.android.permissioncontroller",
    "com.google.android.permissioncontroller",
    "com.oplus.securitypermission",
    "com.coloros.securitypermission",
  )

  /**
   * Launchers & System UI: Allowed during normal app-blocking, but BLOCKED
   * during Full-Phone Lockdown or an active Hard Block.
   */
  val LAUNCHER_AND_SYSTEM_PACKAGES = setOf(
    "com.android.systemui",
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
  )

  fun isEmergencySafetyWhitelisted(packageName: String?): Boolean {
    val pkg = packageName?.trim()?.lowercase() ?: return true
    if (pkg.isEmpty()) return true
    return EMERGENCY_SAFETY_PACKAGES.contains(pkg)
  }

  fun isLauncherOrSystemPackage(packageName: String?): Boolean {
    val pkg = packageName?.trim()?.lowercase() ?: return false
    return LAUNCHER_AND_SYSTEM_PACKAGES.contains(pkg)
  }

  fun isSafetyWhitelisted(packageName: String?): Boolean {
    return isEmergencySafetyWhitelisted(packageName) || isLauncherOrSystemPackage(packageName)
  }

  private fun parseHhmmMins(hhmm: String?): Int? {
    val raw = hhmm?.trim() ?: return null
    val parts = raw.split(":")
    if (parts.size != 2) return null
    val h = parts[0].toIntOrNull() ?: return null
    val m = parts[1].toIntOrNull() ?: return null
    if (h !in 0..23 || m !in 0..59) return null
    return h * 60 + m
  }

  fun isNowInScheduleWindow(
    startHHMM: String?,
    endHHMM: String?,
    nowMs: Long = System.currentTimeMillis(),
  ): Boolean {
    val start = parseHhmmMins(startHHMM) ?: return false
    val end = parseHhmmMins(endHHMM) ?: return false
    if (start == end) return false
    val cal = java.util.Calendar.getInstance().apply { timeInMillis = nowMs }
    val cur = cal.get(java.util.Calendar.HOUR_OF_DAY) * 60 + cal.get(java.util.Calendar.MINUTE)
    return if (start < end) cur in start until end else cur >= start || cur < end
  }

  fun isFullLockdownActive(policy: NativeBlockerPolicy, nowMs: Long = System.currentTimeMillis()): Boolean {
    if (policy.fullPhoneLockdown) return true
    val until = policy.lockdownUntilMs
    if (until != null && nowMs < until) return true
    return isNowInScheduleWindow(policy.lockdownScheduleStartHHMM, policy.lockdownScheduleEndHHMM, nowMs)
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

      val lockdownUntilMs = if (obj.has("lockdownUntilMs") && !obj.isNull("lockdownUntilMs")) {
        obj.optLong("lockdownUntilMs")
      } else {
        null
      }
      val activeUnlockPasses = mutableListOf<NativeUnlockPass>()
      obj.optJSONArray("activeUnlockPasses")?.let { arr ->
        for (i in 0 until arr.length()) {
          val item = arr.optJSONObject(i) ?: continue
          val pkg = item.optString("packageName").trim().lowercase()
          val label = item.optString("appLabel", pkg).trim().ifEmpty { pkg }
          val expires = item.optLong("expiresAtMs", 0L)
          if (pkg.isNotEmpty() && expires > 0L) {
            activeUnlockPasses.add(NativeUnlockPass(pkg, label, expires))
          }
        }
      }

      NativeBlockerPolicy(
        hardBlockActive = obj.optBoolean("hardBlockActive", false),
        hardBlockTitle = obj.optString("hardBlockTitle", "").takeIf { it.isNotBlank() },
        hardBlockDeepLink = obj.optString("hardBlockDeepLink", "").takeIf { it.isNotBlank() },
        scheduledHardBlocks = scheduledHardBlocks,
        fullPhoneLockdown = obj.optBoolean("fullPhoneLockdown", false),
        lockdownUntilMs = lockdownUntilMs,
        lockdownScheduleStartHHMM = obj.optString("lockdownScheduleStartHHMM", "").takeIf { it.isNotBlank() },
        lockdownScheduleEndHHMM = obj.optString("lockdownScheduleEndHHMM", "").takeIf { it.isNotBlank() },
        activeUnlockPasses = activeUnlockPasses,
        availableXp = obj.optInt("availableXp", 0),
        todayXp = obj.optInt("todayXp", 0),
        level = obj.optInt("level", 1).coerceAtLeast(1),
        rankTitle = obj.optString("rankTitle", "Initiate").ifEmpty { "Initiate" },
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
    if (isEmergencySafetyWhitelisted(packageName)) {
      return BlockDecision(blocked = false)
    }
    val pkg = packageName.trim().lowercase()
    val lockdownNow = isFullLockdownActive(policy, nowMs)

    if (policy.hardBlockActive) {
      val label = policy.hardBlockTitle ?: "Blocking Action Gate"
      return BlockDecision(
        blocked = true,
        reason = "Action Gate Active: $label",
        deepLink = policy.hardBlockDeepLink ?: "spine://automations",
        isFullLockdown = lockdownNow,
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
        isFullLockdown = lockdownNow,
      )
    }

    // Active timed XP Unlock Pass overrides Lockdown / Allowlist / Strict Focus for that specific app
    val hasActivePass = policy.activeUnlockPasses.any {
      it.packageName == pkg && nowMs < it.expiresAtMs
    }
    if (hasActivePass) {
      return BlockDecision(blocked = false)
    }

    if (lockdownNow) {
      return BlockDecision(
        blocked = true,
        reason = "Phone Lockdown Active",
        deepLink = "spine://modules/focus?tab=shop",
        isFullLockdown = true,
      )
    }

    if (isLauncherOrSystemPackage(pkg)) {
      return BlockDecision(blocked = false)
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
      return BlockDecision(
        blocked = true,
        reason = "App locked — spend XP in Spine to unlock",
        deepLink = "spine://modules/focus?tab=shop",
      )
    }

    val limit = policy.appLimits.firstOrNull { it.packageOrDomain == pkg }
    if (limit != null && usedTodayMins >= limit.dailyCapMins) {
      return BlockDecision(
        blocked = true,
        reason = "Daily limit (${limit.dailyCapMins}m) reached",
        deepLink = "spine://modules/focus?tab=shop",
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

    val candidateTriggers = buildList {
      policy.scheduledHardBlocks.mapTo(this) { it.triggerAtMs }
      policy.activeUnlockPasses.mapTo(this) { it.expiresAtMs }
      policy.lockdownUntilMs?.let { add(it) }
      parseHhmmMins(policy.lockdownScheduleStartHHMM)?.let { startMins ->
        val cal = java.util.Calendar.getInstance().apply {
          timeInMillis = nowMs
          set(java.util.Calendar.HOUR_OF_DAY, startMins / 60)
          set(java.util.Calendar.MINUTE, startMins % 60)
          set(java.util.Calendar.SECOND, 0)
          set(java.util.Calendar.MILLISECOND, 0)
        }
        if (cal.timeInMillis <= nowMs) {
          cal.add(java.util.Calendar.DAY_OF_YEAR, 1)
        }
        add(cal.timeInMillis)
      }
    }
    val nextTriggerMs = candidateTriggers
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
