package com.psychomobile

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import java.util.Locale

/** Dictée et lecture à voix haute avec les services gratuits d'Android, sans clé ni SDK. */
class CoachVoiceModule(reactContext: ReactApplicationContext) :
  NativeCoachVoiceSpec(reactContext) {

  private val main = Handler(Looper.getMainLooper())
  private val recognizerSilent = Runnable { onRecognizerSilent() }
  private var recognizer: SpeechRecognizer? = null
  private var preferOffline = true
  private var tts: TextToSpeech? = null
  private var ttsReady = false
  private var pendingSpeech: String? = null

  override fun getName() = NAME

  private val prefs
    get() = reactApplicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  private fun refuseOnDevice() = prefs.edit().putBoolean(KEY_ON_DEVICE_REFUSED, true).apply()

  private fun onDeviceUsable() =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
      !prefs.getBoolean(KEY_ON_DEVICE_REFUSED, false) &&
      SpeechRecognizer.isOnDeviceRecognitionAvailable(reactApplicationContext)

  override fun getStatus(promise: Promise) {
    val context = reactApplicationContext
    val engines =
      context.packageManager.queryIntentServices(
        Intent(TextToSpeech.Engine.INTENT_ACTION_TTS_SERVICE),
        0,
      )
    promise.resolve(
      Arguments.createMap().apply {
        putBoolean(
          "canListen",
          onDeviceUsable() || SpeechRecognizer.isRecognitionAvailable(context),
        )
        putBoolean("canSpeak", engines.isNotEmpty())
        putBoolean("onDevice", onDeviceUsable())
      },
    )
  }

  private fun recognitionIntent() =
    Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(
        RecognizerIntent.EXTRA_LANGUAGE_MODEL,
        RecognizerIntent.LANGUAGE_MODEL_FREE_FORM,
      )
      putExtra(RecognizerIntent.EXTRA_LANGUAGE, LANGUAGE_TAG)
      putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
      putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, preferOffline)
      putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, reactApplicationContext.packageName)
    }

  private fun newRecognizer(): SpeechRecognizer =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && onDeviceUsable()) {
      SpeechRecognizer.createOnDeviceSpeechRecognizer(reactApplicationContext)
    } else {
      SpeechRecognizer.createSpeechRecognizer(reactApplicationContext)
    }

  // SpeechRecognizer n'accepte que le fil principal.
  override fun startListening() {
    main.post {
      recognizer?.destroy()
      recognizer =
        newRecognizer().apply {
          setRecognitionListener(listener)
          startListening(recognitionIntent())
        }
      main.postDelayed(recognizerSilent, READY_TIMEOUT_MS)
    }
  }

  // Un service annoncé mais inutilisable ne prévient pas : sans ce délai, l'écoute ne finirait jamais.
  private fun onRecognizerSilent() {
    val wasOnDevice = onDeviceUsable()
    if (wasOnDevice) refuseOnDevice()
    recognizer?.destroy()
    recognizer = null
    emitOnVoiceError(if (wasOnDevice) "local-unavailable" else "unknown")
  }

  override fun stopListening() {
    main.post {
      main.removeCallbacks(recognizerSilent)
      recognizer?.cancel()
      recognizer?.destroy()
      recognizer = null
    }
  }

  private fun firstResult(bundle: Bundle?) =
    bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()

  private fun errorCode(error: Int) =
    when (error) {
      SpeechRecognizer.ERROR_NO_MATCH,
      SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "no-speech"
      SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "permission"
      SpeechRecognizer.ERROR_RECOGNIZER_BUSY,
      SpeechRecognizer.ERROR_TOO_MANY_REQUESTS -> "busy"
      SpeechRecognizer.ERROR_NETWORK,
      SpeechRecognizer.ERROR_NETWORK_TIMEOUT,
      SpeechRecognizer.ERROR_SERVER -> "network"
      else -> "unknown"
    }

  private val listener =
    object : RecognitionListener {
      override fun onReadyForSpeech(params: Bundle?) {
        main.removeCallbacks(recognizerSilent)
      }

      override fun onBeginningOfSpeech() = Unit

      override fun onRmsChanged(rmsdB: Float) = Unit

      override fun onBufferReceived(buffer: ByteArray?) = Unit

      override fun onEndOfSpeech() = Unit

      override fun onEvent(eventType: Int, params: Bundle?) = Unit

      override fun onPartialResults(partialResults: Bundle?) {
        val text = firstResult(partialResults)
        if (text.isNotEmpty()) emitOnPartialText(text)
      }

      override fun onResults(results: Bundle?) = emitOnFinalText(firstResult(results))

      override fun onError(error: Int) {
        main.removeCallbacks(recognizerSilent)
        emitOnVoiceError(
          if (error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED ||
            error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE
          ) {
            onFrenchMissing(error)
          } else {
            errorCode(error)
          },
        )
      }
    }

  // Le français manque : on le télécharge si Android le permet, sinon le prochain essai passe en ligne.
  private fun onFrenchMissing(error: Int): String {
    val onDevice = onDeviceUsable()
    if (onDevice &&
      error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE &&
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
    ) {
      recognizer?.triggerModelDownload(recognitionIntent())
      return "language-download"
    }
    if (onDevice) refuseOnDevice() else preferOffline = false
    return "language-unsupported"
  }

  override fun speak(text: String) {
    val engine = tts
    when {
      engine == null -> {
        pendingSpeech = text
        tts = TextToSpeech(reactApplicationContext) { status -> onTtsInit(status) }
      }
      ttsReady -> say(engine, text)
      else -> pendingSpeech = text
    }
  }

  // Une voix réseau enverrait le texte du coach à l'éditeur du moteur : seules les voix installées comptent.
  private fun frenchVoice(engine: TextToSpeech): Voice? =
    engine.voices
      ?.filter { voice ->
        voice.locale.language == Locale.FRENCH.language &&
          !voice.isNetworkConnectionRequired &&
          TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in voice.features
      }
      ?.sortedWith(compareBy({ it.locale != Locale.FRANCE }, { -it.quality }))
      ?.firstOrNull()

  private fun onTtsInit(status: Int) {
    val engine = tts ?: return
    val voice = if (status == TextToSpeech.SUCCESS) frenchVoice(engine) else null
    if (voice == null) {
      engine.shutdown()
      tts = null
      pendingSpeech = null
      emitOnVoiceError("tts-language")
      return
    }
    engine.voice = voice
    engine.setOnUtteranceProgressListener(
      object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String?) = Unit

        override fun onDone(utteranceId: String?) = emitOnSpeakDone()

        @Deprecated("Remplacée par onError(String, Int) à partir d'Android 5")
        override fun onError(utteranceId: String?) = emitOnVoiceError("tts")
      },
    )
    ttsReady = true
    pendingSpeech?.let { say(engine, it) }
    pendingSpeech = null
  }

  private fun say(engine: TextToSpeech, text: String) {
    engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, UTTERANCE_ID)
  }

  override fun stopSpeaking() {
    pendingSpeech = null
    tts?.stop()
  }

  override fun invalidate() {
    main.post {
      main.removeCallbacks(recognizerSilent)
      recognizer?.destroy()
      recognizer = null
    }
    tts?.shutdown()
    tts = null
    ttsReady = false
    super.invalidate()
  }

  companion object {
    const val NAME = "CoachVoice"
    private const val LANGUAGE_TAG = "fr-FR"
    private const val UTTERANCE_ID = "coach"
    private const val READY_TIMEOUT_MS = 4_000L
    private const val PREFS_NAME = "coach_voice"
    private const val KEY_ON_DEVICE_REFUSED = "on_device_refused"
  }
}
