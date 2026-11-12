package com.spine.systemhooks

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle

class SpineShareReceiverActivity : Activity() {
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
        @Suppress("DEPRECATION")
        val stream = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
        imageUri = stream?.toString()
        sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()
      } else {
        val raw = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()
        if (!raw.isNullOrEmpty()) {
          if (raw.startsWith("http://") || raw.startsWith("https://")) {
            sharedUrl = raw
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
    startActivity(launchIntent)
    finish()
  }
}
