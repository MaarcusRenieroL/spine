package com.spine.systemhooks

import java.net.URI

data class AutofillEntry(
  val id: String,
  val type: String,
  val title: String,
  val username: String?,
  val password: String?,
  val totpSecret: String?,
  val cardNumber: String?,
  val cardExpiry: String?,
  val cardCvv: String?,
  val identityName: String?,
  val identityEmail: String?,
  val identityPhone: String?,
  val domains: List<String>,
  val appIds: List<String>,
)

data class PendingShare(
  val source: String,
  val text: String?,
  val url: String?,
  val imageUri: String?,
)

/**
 * Strictly in-memory store for unlocked Vault autofill candidates and transient
 * share-sheet payloads. Never writes secrets to SharedPreferences or disk.
 */
object AutofillMemoryStore {
  private val publicSuffixes = setOf(
    "co.in",
    "co.uk",
    "org.uk",
    "gov.in",
    "ac.in",
    "com.au",
    "net.au",
    "org.au",
    "co.jp",
  )

  @Volatile
  private var entries: List<AutofillEntry> = emptyList()

  @Volatile
  private var pendingShare: PendingShare? = null

  fun isUnlocked(): Boolean = entries.isNotEmpty()

  fun replaceAll(next: List<AutofillEntry>) {
    entries = next.toList()
  }

  fun clear() {
    entries = emptyList()
  }

  fun setPendingShare(share: PendingShare) {
    pendingShare = share
  }

  fun consumePendingShare(): PendingShare? {
    val current = pendingShare
    pendingShare = null
    return current
  }

  fun normalizeDomain(raw: String?): String? {
    val trimmed = raw?.trim() ?: return null
    if (trimmed.isEmpty() || trimmed.any { it.isWhitespace() } || trimmed.contains("@")) {
      return null
    }
    val host = try {
      val withScheme = if (trimmed.contains("://")) trimmed else "https://$trimmed"
      URI(withScheme).host?.lowercase()?.trimEnd('.')?.removePrefix("www.")
    } catch (_: Throwable) {
      null
    }
    if (host.isNullOrEmpty() || !host.contains(".") || publicSuffixes.contains(host)) {
      return null
    }
    return host
  }

  fun matchesDomain(savedDomain: String, targetDomain: String): Boolean {
    val saved = normalizeDomain(savedDomain) ?: return false
    val target = normalizeDomain(targetDomain) ?: return false
    return saved == target || target.endsWith(".$saved")
  }

  fun match(webDomain: String?, packageName: String?): List<AutofillEntry> {
    val normalizedTarget = normalizeDomain(webDomain)
    val pkg = packageName?.trim()?.lowercase()?.takeIf { it.isNotEmpty() }

    val exactPkg = mutableListOf<AutofillEntry>()
    val domainMatches = mutableListOf<AutofillEntry>()
    val generic = mutableListOf<AutofillEntry>()

    for (entry in entries) {
      when (entry.type) {
        "LOGIN" -> {
          val hasPkg = pkg != null && entry.appIds.any { it.trim().lowercase() == pkg }
          if (hasPkg) {
            exactPkg.add(entry)
          } else if (normalizedTarget != null && entry.domains.any { matchesDomain(it, normalizedTarget) }) {
            domainMatches.add(entry)
          }
        }
        "CARD", "IDENTITY" -> generic.add(entry)
      }
    }
    return exactPkg + domainMatches + generic
  }
}
