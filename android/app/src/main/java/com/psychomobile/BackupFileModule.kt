package com.psychomobile

import android.app.Activity
import android.content.Intent
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import java.io.ByteArrayOutputStream
import java.io.IOException

/**
 * Enregistre et relit un fichier de sauvegarde avec le sélecteur de fichiers d'Android.
 * La personne choisit elle-même l'emplacement : aucune permission de stockage n'est nécessaire.
 */
class BackupFileModule(reactContext: ReactApplicationContext) :
  NativeBackupFileSpec(reactContext), ActivityEventListener {

  private var pending: Promise? = null
  private var pendingContent: String? = null

  init {
    reactContext.addActivityEventListener(this)
  }

  override fun getName() = NAME

  override fun save(fileName: String, content: String, promise: Promise) {
    val intent =
      Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = "application/json"
        putExtra(Intent.EXTRA_TITLE, fileName)
      }
    start(intent, REQUEST_SAVE, promise, content)
  }

  override fun open(promise: Promise) {
    // Selon l'application de fichiers, un .json n'a pas toujours le type application/json.
    val intent =
      Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = "*/*"
      }
    start(intent, REQUEST_OPEN, promise, null)
  }

  private fun start(intent: Intent, requestCode: Int, promise: Promise, content: String?) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null || pending != null) {
      promise.reject("backup_busy", "Sélecteur de fichiers indisponible")
      return
    }
    pending = promise
    pendingContent = content
    try {
      activity.startActivityForResult(intent, requestCode)
    } catch (e: Exception) {
      pending = null
      pendingContent = null
      promise.reject("backup_no_picker", e)
    }
  }

  override fun onActivityResult(
    activity: Activity,
    requestCode: Int,
    resultCode: Int,
    data: Intent?,
  ) {
    if (requestCode != REQUEST_SAVE && requestCode != REQUEST_OPEN) return
    val promise = pending ?: return
    val content = pendingContent
    pending = null
    pendingContent = null

    val uri = data?.data
    if (resultCode != Activity.RESULT_OK || uri == null) {
      if (requestCode == REQUEST_SAVE) promise.resolve(false) else promise.resolve(null)
      return
    }
    try {
      val resolver = reactApplicationContext.contentResolver
      if (requestCode == REQUEST_SAVE) {
        val stream = resolver.openOutputStream(uri, "wt") ?: throw IOException("Écriture impossible")
        stream.use { it.write((content ?: "").toByteArray(Charsets.UTF_8)) }
        promise.resolve(true)
      } else {
        val stream = resolver.openInputStream(uri) ?: throw IOException("Lecture impossible")
        val bytes =
          stream.use { input ->
            val buffer = ByteArrayOutputStream()
            val chunk = ByteArray(64 * 1024)
            while (true) {
              val read = input.read(chunk)
              if (read < 0) break
              buffer.write(chunk, 0, read)
              if (buffer.size() > MAX_BYTES) throw IOException("Fichier trop volumineux")
            }
            buffer.toByteArray()
          }
        promise.resolve(String(bytes, Charsets.UTF_8))
      }
    } catch (e: Exception) {
      promise.reject("backup_io", e)
    }
  }

  override fun onNewIntent(intent: Intent) = Unit

  companion object {
    const val NAME = "BackupFile"
    private const val REQUEST_SAVE = 7301
    private const val REQUEST_OPEN = 7302
    private const val MAX_BYTES = 20 * 1024 * 1024
  }
}
