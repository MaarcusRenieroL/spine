package com.spine.systemhooks

import android.app.PendingIntent
import android.app.assist.AssistStructure
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.CancellationSignal
import android.service.autofill.AutofillService
import android.service.autofill.Dataset
import android.service.autofill.FillCallback
import android.service.autofill.FillRequest
import android.service.autofill.FillResponse
import android.service.autofill.SaveCallback
import android.service.autofill.SaveInfo
import android.service.autofill.SaveRequest
import android.text.InputType
import android.view.View
import android.view.autofill.AutofillId
import android.view.autofill.AutofillValue
import android.widget.RemoteViews
import androidx.annotation.RequiresApi

@RequiresApi(Build.VERSION_CODES.O)
class SpineAutofillService : AutofillService() {

  private data class ParsedFields(
    var webDomain: String? = null,
    var packageName: String? = null,
    var usernameId: AutofillId? = null,
    var passwordId: AutofillId? = null,
    var cardNumberId: AutofillId? = null,
    var cardExpiryId: AutofillId? = null,
    var cardCvvId: AutofillId? = null,
    var identityNameId: AutofillId? = null,
    var identityEmailId: AutofillId? = null,
    var identityPhoneId: AutofillId? = null,
  ) {
    fun hasAnyField(): Boolean =
      usernameId != null ||
        passwordId != null ||
        cardNumberId != null ||
        cardExpiryId != null ||
        cardCvvId != null ||
        identityNameId != null ||
        identityEmailId != null ||
        identityPhoneId != null
  }

  override fun onFillRequest(
    request: FillRequest,
    cancellationSignal: CancellationSignal,
    callback: FillCallback,
  ) {
    val structure = request.fillContexts.lastOrNull()?.structure
    if (structure == null) {
      callback.onSuccess(null)
      return
    }

    val fields = ParsedFields(packageName = structure.activityComponent?.packageName)
    for (i in 0 until structure.windowNodeCount) {
      val root = structure.getWindowNodeAt(i).rootViewNode ?: continue
      traverseNode(root, fields)
    }

    if (!fields.hasAnyField()) {
      callback.onSuccess(null)
      return
    }

    if (!AutofillMemoryStore.isUnlocked()) {
      val authIntent = Intent(Intent.ACTION_VIEW, Uri.parse("spine://vault?autofill=1")).apply {
        setPackage(packageName)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
      val authPi = PendingIntent.getActivity(
        this,
        901,
        authIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      val presentation = RemoteViews(packageName, android.R.layout.simple_list_item_1).apply {
        setTextViewText(android.R.id.text1, "Unlock Spine Vault to autofill")
      }
      val responseBuilder = FillResponse.Builder()
      val targetIds = listOfNotNull(
        fields.usernameId,
        fields.passwordId,
        fields.cardNumberId,
        fields.cardExpiryId,
        fields.cardCvvId,
        fields.identityNameId,
        fields.identityEmailId,
        fields.identityPhoneId,
      ).toTypedArray()
      if (targetIds.isNotEmpty()) {
        responseBuilder.setAuthentication(targetIds, authPi.intentSender, presentation)
        callback.onSuccess(responseBuilder.build())
      } else {
        callback.onSuccess(null)
      }
      return
    }

    val matches = AutofillMemoryStore.match(fields.webDomain, fields.packageName)
    if (matches.isEmpty()) {
      callback.onSuccess(null)
      return
    }

    val responseBuilder = FillResponse.Builder()
    var added = 0
    for (entry in matches.take(8)) {
      val dataset = buildDataset(entry, fields) ?: continue
      responseBuilder.addDataset(dataset)
      added++
    }

    if (added == 0) {
      callback.onSuccess(null)
      return
    }

    val usernameId = fields.usernameId
    val passwordId = fields.passwordId
    if (usernameId != null && passwordId != null) {
      val saveInfo = SaveInfo.Builder(
        SaveInfo.SAVE_DATA_TYPE_PASSWORD,
        arrayOf(usernameId, passwordId),
      ).build()
      responseBuilder.setSaveInfo(saveInfo)
    }

    callback.onSuccess(responseBuilder.build())
  }

  override fun onSaveRequest(request: SaveRequest, callback: SaveCallback) {
    callback.onSuccess()
  }

  private fun buildDataset(entry: AutofillEntry, fields: ParsedFields): Dataset? {
    val presentation = RemoteViews(packageName, android.R.layout.simple_list_item_1).apply {
      val subtitle = entry.username ?: entry.identityEmail ?: entry.title
      val totpHint = if (!entry.totpSecret.isNullOrEmpty()) " · 2FA" else ""
      setTextViewText(android.R.id.text1, "${entry.title} ($subtitle)$totpHint")
    }
    val builder = Dataset.Builder(presentation)
    var hasValue = false

    if (entry.type == "LOGIN") {
      if (fields.usernameId != null && !entry.username.isNullOrEmpty()) {
        builder.setValue(fields.usernameId!!, AutofillValue.forText(entry.username))
        hasValue = true
      }
      if (fields.passwordId != null && !entry.password.isNullOrEmpty()) {
        builder.setValue(fields.passwordId!!, AutofillValue.forText(entry.password))
        hasValue = true
      }
    } else if (entry.type == "CARD") {
      if (fields.cardNumberId != null && !entry.cardNumber.isNullOrEmpty()) {
        builder.setValue(fields.cardNumberId!!, AutofillValue.forText(entry.cardNumber))
        hasValue = true
      }
      if (fields.cardExpiryId != null && !entry.cardExpiry.isNullOrEmpty()) {
        builder.setValue(fields.cardExpiryId!!, AutofillValue.forText(entry.cardExpiry))
        hasValue = true
      }
      if (fields.cardCvvId != null && !entry.cardCvv.isNullOrEmpty()) {
        builder.setValue(fields.cardCvvId!!, AutofillValue.forText(entry.cardCvv))
        hasValue = true
      }
    } else if (entry.type == "IDENTITY") {
      if (fields.identityNameId != null && !entry.identityName.isNullOrEmpty()) {
        builder.setValue(fields.identityNameId!!, AutofillValue.forText(entry.identityName))
        hasValue = true
      }
      if (fields.identityEmailId != null && !entry.identityEmail.isNullOrEmpty()) {
        builder.setValue(fields.identityEmailId!!, AutofillValue.forText(entry.identityEmail))
        hasValue = true
      }
      if (fields.identityPhoneId != null && !entry.identityPhone.isNullOrEmpty()) {
        builder.setValue(fields.identityPhoneId!!, AutofillValue.forText(entry.identityPhone))
        hasValue = true
      }
    }

    return if (hasValue) builder.build() else null
  }

  private fun traverseNode(node: AssistStructure.ViewNode, fields: ParsedFields) {
    if (fields.webDomain == null && !node.webDomain.isNullOrBlank()) {
      fields.webDomain = node.webDomain
    }

    val id = node.autofillId
    if (id != null) {
      val hints = node.autofillHints?.map { it.lowercase() } ?: emptyList()
      val hintText = (node.hint ?: "").lowercase()
      val inputType = node.inputType
      val isPasswordType =
        (inputType and InputType.TYPE_MASK_CLASS) == InputType.TYPE_CLASS_TEXT &&
          ((inputType and InputType.TYPE_MASK_VARIATION) == InputType.TYPE_TEXT_VARIATION_PASSWORD ||
            (inputType and InputType.TYPE_MASK_VARIATION) == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD ||
            (inputType and InputType.TYPE_MASK_VARIATION) == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD)

      when {
        hints.any { it.contains("password") } || isPasswordType || hintText.contains("password") -> {
          if (fields.passwordId == null) fields.passwordId = id
        }
        hints.any { it.contains("creditcardnumber") } || hintText.contains("card number") -> {
          if (fields.cardNumberId == null) fields.cardNumberId = id
        }
        hints.any { it.contains("creditcardexpiration") } || hintText.contains("expiry") -> {
          if (fields.cardExpiryId == null) fields.cardExpiryId = id
        }
        hints.any { it.contains("creditcardsecuritycode") } || hintText.contains("cvv") -> {
          if (fields.cardCvvId == null) fields.cardCvvId = id
        }
        hints.any { it.contains("username") || it.contains("emailaddress") } ||
          hintText.contains("username") ||
          hintText.contains("email") -> {
          if (fields.usernameId == null) fields.usernameId = id
          if (fields.identityEmailId == null && (hints.any { it.contains("email") } || hintText.contains("email"))) {
            fields.identityEmailId = id
          }
        }
        hints.any { it.contains(View.AUTOFILL_HINT_PHONE.lowercase()) || it.contains("phone") } ||
          hintText.contains("phone") -> {
          if (fields.identityPhoneId == null) fields.identityPhoneId = id
        }
        hints.any { it.contains("personname") || it == "name" } || hintText.contains("full name") -> {
          if (fields.identityNameId == null) fields.identityNameId = id
        }
      }
    }

    for (i in 0 until node.childCount) {
      traverseNode(node.getChildAt(i), fields)
    }
  }
}
