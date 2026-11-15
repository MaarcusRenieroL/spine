package com.spine.systemhooks

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.view.autofill.AutofillManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SpineSystemHooksModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SpineSystemHooks")

    Function("isSupported") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
    }

    Function("isAutofillServiceEnabled") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@Function false
      val context = appContext.reactContext ?: return@Function false
      val manager = context.getSystemService(AutofillManager::class.java)
      manager?.hasEnabledAutofillServices() == true
    }

    AsyncFunction("openAutofillSettings") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@AsyncFunction false
      val context = appContext.reactContext ?: return@AsyncFunction false
      val intent = Intent(Settings.ACTION_REQUEST_SET_AUTOFILL_SERVICE).apply {
        data = Uri.parse("package:${context.packageName}")
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      context.startActivity(intent)
      true
    }

    AsyncFunction("syncAutofillEntries") { rawEntries: List<Map<String, Any?>> ->
      val parsed = rawEntries.mapNotNull { row ->
        val id = row["id"] as? String ?: return@mapNotNull null
        val type = row["type"] as? String ?: return@mapNotNull null
        val title = row["title"] as? String ?: return@mapNotNull null
        @Suppress("UNCHECKED_CAST")
        val domains = (row["domains"] as? List<*>)?.filterIsInstance<String>() ?: emptyList()
        @Suppress("UNCHECKED_CAST")
        val appIds = (row["appIds"] as? List<*>)?.filterIsInstance<String>() ?: emptyList()

        AutofillEntry(
          id = id,
          type = type,
          title = title,
          username = row["username"] as? String,
          password = row["password"] as? String,
          totpSecret = row["totpSecret"] as? String,
          cardNumber = row["cardNumber"] as? String,
          cardExpiry = row["cardExpiry"] as? String,
          cardCvv = row["cardCvv"] as? String,
          identityName = row["identityName"] as? String,
          identityEmail = row["identityEmail"] as? String,
          identityPhone = row["identityPhone"] as? String,
          domains = domains,
          appIds = appIds,
        )
      }
      AutofillMemoryStore.replaceAll(parsed)
      true
    }

    AsyncFunction("clearAutofillEntries") {
      AutofillMemoryStore.clear()
      true
    }

    AsyncFunction("consumePendingShare") {
      val share = AutofillMemoryStore.consumePendingShare() ?: return@AsyncFunction null
      mapOf(
        "source" to share.source,
        "text" to share.text,
        "url" to share.url,
        "imageUri" to share.imageUri,
      )
    }
  }
}
