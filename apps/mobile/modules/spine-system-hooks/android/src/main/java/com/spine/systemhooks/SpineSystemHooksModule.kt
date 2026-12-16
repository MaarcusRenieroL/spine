package com.spine.systemhooks

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.view.autofill.AutofillManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Locale
import java.util.UUID

class SpineSystemHooksModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var speechRecognizer: SpeechRecognizer? = null
  private var tts: TextToSpeech? = null
  private var ttsReady = false
  private var pendingSpeakText: String? = null
  private var pendingSpeakVoiceId: String? = null

  private fun destroyRecognizerOnMain() {
    mainHandler.post {
      speechRecognizer?.let { rec ->
        runCatching { rec.cancel() }
        runCatching { rec.destroy() }
      }
      speechRecognizer = null
    }
  }

  private fun ensureTts(onReady: () -> Unit) {
    val context = appContext.reactContext ?: return
    if (tts != null && ttsReady) {
      onReady()
      return
    }
    if (tts == null) {
      tts = TextToSpeech(context.applicationContext) { status ->
        if (status == TextToSpeech.SUCCESS) {
          tts?.language = Locale.getDefault()
          tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {
              sendEvent("onTtsStart", emptyMap<String, Any?>())
            }

            override fun onDone(utteranceId: String?) {
              sendEvent("onTtsDone", emptyMap<String, Any?>())
            }

            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
              sendEvent("onTtsDone", emptyMap<String, Any?>())
            }

            override fun onError(utteranceId: String?, errorCode: Int) {
              sendEvent("onTtsDone", emptyMap<String, Any?>())
            }
          })
          ttsReady = true
          val queued = pendingSpeakText
          val queuedVoice = pendingSpeakVoiceId
          pendingSpeakText = null
          pendingSpeakVoiceId = null
          if (!queued.isNullOrBlank()) {
            applyVoice(queuedVoice)
            val id = UUID.randomUUID().toString()
            tts?.speak(queued, TextToSpeech.QUEUE_FLUSH, null, id)
          }
          onReady()
        }
      }
    }
  }

  private fun applyVoice(voiceId: String?) {
    val engine = tts ?: return
    if (voiceId.isNullOrBlank()) return
    val match = engine.voices?.firstOrNull { it.name == voiceId }
    if (match != null) {
      engine.voice = match
    }
  }

  override fun definition() = ModuleDefinition {
    Name("SpineSystemHooks")

    Events(
      "onVoicePartial",
      "onVoiceResult",
      "onVoiceRms",
      "onVoiceError",
      "onVoiceEnd",
      "onTtsStart",
      "onTtsDone",
    )

    OnDestroy {
      destroyRecognizerOnMain()
      tts?.let { engine ->
        runCatching { engine.stop() }
        runCatching { engine.shutdown() }
      }
      tts = null
      ttsReady = false
    }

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

    Function("canRequestPackageInstalls") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@Function true
      val context = appContext.reactContext ?: return@Function false
      context.packageManager.canRequestPackageInstalls()
    }

    AsyncFunction("openUnknownSourcesSettings") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@AsyncFunction false
      val context = appContext.reactContext ?: return@AsyncFunction false
      val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
        data = Uri.parse("package:${context.packageName}")
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      context.startActivity(intent)
      true
    }

    AsyncFunction("installApk") { contentUri: String ->
      if (!contentUri.startsWith("content://")) return@AsyncFunction false
      val context = appContext.reactContext ?: return@AsyncFunction false
      val intent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(Uri.parse(contentUri), "application/vnd.android.package-archive")
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION
      }
      context.startActivity(intent)
      true
    }

    Function("isVoiceRecognitionAvailable") {
      val context = appContext.reactContext ?: return@Function false
      SpeechRecognizer.isRecognitionAvailable(context)
    }

    AsyncFunction("startVoiceListening") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      if (!SpeechRecognizer.isRecognitionAvailable(context)) {
        sendEvent("onVoiceError", mapOf("message" to "Speech recognition is unavailable on this device."))
        return@AsyncFunction false
      }
      mainHandler.post {
        speechRecognizer?.let { prev ->
          runCatching { prev.cancel() }
          runCatching { prev.destroy() }
        }
        val recognizer = SpeechRecognizer.createSpeechRecognizer(context.applicationContext)
        speechRecognizer = recognizer
        recognizer.setRecognitionListener(object : RecognitionListener {
          override fun onReadyForSpeech(params: Bundle?) {}
          override fun onBeginningOfSpeech() {}
          override fun onRmsChanged(rmsdB: Float) {
            sendEvent("onVoiceRms", mapOf("rms" to rmsdB.toDouble()))
          }

          override fun onBufferReceived(buffer: ByteArray?) {}
          override fun onEndOfSpeech() {
            sendEvent("onVoiceEnd", emptyMap<String, Any?>())
          }

          override fun onError(error: Int) {
            val msg = when (error) {
              SpeechRecognizer.ERROR_AUDIO -> "Audio recording error."
              SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission required."
              SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Network speech error."
              SpeechRecognizer.ERROR_NO_MATCH -> "Didn't catch that. Tap to try again."
              SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No speech detected."
              else -> "Speech recognition error ($error)."
            }
            sendEvent("onVoiceError", mapOf("message" to msg, "code" to error))
          }

          override fun onResults(results: Bundle?) {
            val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
            val text = matches?.firstOrNull()?.trim() ?: ""
            sendEvent("onVoiceResult", mapOf("text" to text))
          }

          override fun onPartialResults(partialResults: Bundle?) {
            val matches = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
            val text = matches?.firstOrNull()?.trim() ?: ""
            if (text.isNotEmpty()) {
              sendEvent("onVoicePartial", mapOf("text" to text))
            }
          }

          override fun onEvent(eventType: Int, params: Bundle?) {}
        })

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
          putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
        }
        recognizer.startListening(intent)
      }
      true
    }

    AsyncFunction("stopVoiceListening") {
      mainHandler.post {
        speechRecognizer?.let { rec ->
          runCatching { rec.stopListening() }
        }
      }
      true
    }

    AsyncFunction("getAvailableVoices") { promise: expo.modules.kotlin.Promise ->
      ensureTts {
        val voices = (tts?.voices ?: emptySet())
          .filter { !it.isNetworkConnectionRequired && it.locale.language == Locale.ENGLISH.language }
          .sortedBy { it.name }
          .take(30)
          .map { v ->
            mapOf(
              "id" to v.name,
              "name" to "${v.locale.displayCountry.ifBlank { v.locale.language }} · ${v.name}",
              "language" to v.locale.toLanguageTag(),
            )
          }
        promise.resolve(voices)
      }
    }

    AsyncFunction("speakText") { text: String, voiceId: String? ->
      val trimmed = text.trim()
      if (trimmed.isEmpty()) return@AsyncFunction false
      pendingSpeakText = trimmed
      pendingSpeakVoiceId = voiceId
      ensureTts {
        val queued = pendingSpeakText
        val queuedVoice = pendingSpeakVoiceId
        pendingSpeakText = null
        pendingSpeakVoiceId = null
        if (!queued.isNullOrBlank()) {
          applyVoice(queuedVoice)
          val id = UUID.randomUUID().toString()
          tts?.speak(queued, TextToSpeech.QUEUE_FLUSH, null, id)
        }
      }
      true
    }

    AsyncFunction("stopSpeaking") {
      pendingSpeakText = null
      tts?.stop()
      sendEvent("onTtsDone", emptyMap<String, Any?>())
      true
    }
  }
}
