package dev.duomogrid.app

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.provider.MediaStore
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import java.io.File
import java.util.UUID

/**
 * The desk's file inputs: the system picker together with the system camera app. The camera is reached through an
 * intent and writes into the app's cache through the `FileProvider`, so the app declares no `CAMERA` permission.
 * A WebView ignores every further tap on a file input until the last callback is answered, so each one is answered
 * exactly once, with null when nothing was chosen.
 */
class FileChooser(private val activity: Activity) {
    private var pending: ValueCallback<Array<Uri>>? = null
    private var photo: File? = null

    /** The chrome client of a desk paired with [server]; a page on any other origin gets no picker. */
    fun client(server: String): WebChromeClient = object : WebChromeClient() {
        override fun onShowFileChooser(
            view: WebView,
            callback: ValueCallback<Array<Uri>>,
            params: FileChooserParams,
        ): Boolean {
            cancel()
            if (!Origins.same(view.url, server)) {
                callback.onReceiveValue(null)
                return true
            }
            pending = callback
            open(AcceptedTypes.of(params.acceptTypes), params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
            return true
        }
    }

    private fun open(types: AcceptedTypes, multiple: Boolean) {
        val picker = Intent(Intent.ACTION_GET_CONTENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(types.intentType)
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
        if (types.mimeTypes.size > 1) picker.putExtra(Intent.EXTRA_MIME_TYPES, types.mimeTypes.toTypedArray())
        val chooser = Intent.createChooser(picker, null)
        if (types.takesPhoto) chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(camera()))
        try {
            activity.startActivityForResult(chooser, REQUEST)
        } catch (e: ActivityNotFoundException) {
            cancel()
        }
    }

    private fun camera(): Intent {
        val file = SharedCache.newFile(activity.cacheDir, SharedCache.CAMERA, "photo-${UUID.randomUUID()}.jpg")
        photo = file
        val uri = SharedCache.uri(activity, file)
        return Intent(MediaStore.ACTION_IMAGE_CAPTURE)
            .putExtra(MediaStore.EXTRA_OUTPUT, uri)
            // The grant follows the clip data, also through the chooser.
            .apply { clipData = ClipData.newRawUri("", uri) }
            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }

    /** True when the result was the picker's. */
    fun onResult(requestCode: Int, resultCode: Int, data: Intent?): Boolean {
        if (requestCode != REQUEST) return false
        answer(if (resultCode == Activity.RESULT_OK) chosen(data) else emptyList())
        return true
    }

    /** A camera app answers without data: its photo is the file it was given. */
    private fun chosen(data: Intent?): List<Uri> {
        photo?.takeIf { it.length() > 0 }?.let { return listOf(SharedCache.uri(activity, it)) }
        val clip = data?.clipData
        val uris = if (clip != null) {
            (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri }
        } else {
            listOfNotNull(data?.data)
        }
        // Another app chose these: a `file:` address could point into this app's own storage.
        return uris.filter { it.scheme == "content" }
    }

    /** Answers a waiting file input with nothing, also before its WebView goes. */
    fun cancel() = answer(emptyList())

    private fun answer(uris: List<Uri>) {
        val callback = pending ?: return
        pending = null
        photo = null
        callback.onReceiveValue(uris.takeIf { it.isNotEmpty() }?.toTypedArray())
    }

    private companion object {
        const val REQUEST = 1
    }
}
