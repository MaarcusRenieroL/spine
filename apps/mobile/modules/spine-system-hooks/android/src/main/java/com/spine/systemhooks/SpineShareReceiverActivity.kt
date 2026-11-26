package com.spine.systemhooks

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle

class SpineShareReceiverActivity : Activity() {
  private val urlRegex = Regex("""https?://\S+""", RegexOption.IGNORE_CASE)

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    val action = intent?.action
    val type = intent?.type ?: ""

    var source = "share"
    var sharedText: String? = null
    var sharedUrl: String? = null
    var imageUri: String? = null

    if (action == Intent.ACTION_PROCESS_TEXT) {
      source = "selection"
      sharedText = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.toString()?.trim()
    } else if (action == Intent.ACTION_SEND) {
      if (type.startsWith("image/")) {
        val stream = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
          @Suppress("DEPRECATION")
          intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
        }
        imageUri = stream?.toString()
        sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()
      } else {
        val raw = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()
        if (!raw.isNullOrEmpty()) {
          val urlMatch = urlRegex.find(raw)
          if (urlMatch != null) {
            sharedUrl = urlMatch.value.trimEnd('.', ',', ')', ';', ']', '>')
            val remaining = raw.removeRange(urlMatch.range).trim()
            if (remaining.isNotEmpty()) {
              sharedText = remaining
            }
          } else {
            sharedText = raw
          }
        }
      }
    }

    AutofillMemoryStore.setPendingShare(
      PendingShare(
        source = source,
        text = sharedText,
        url = sharedUrl,
        imageUri = imageUri,
      ),
    )

    val deepLink = Uri.parse("spine://share-capture?source=$source")
    val launchIntent = Intent(Intent.ACTION_VIEW, deepLink).apply {
      setPackage(packageName)
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    try {
      startActivity(launchIntent)
    } catch (_: Throwable) {
    }
    finish()
  }
}
