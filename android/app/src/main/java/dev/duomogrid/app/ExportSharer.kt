package dev.duomogrid.app

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import android.widget.Toast
import androidx.webkit.WebViewCompat
import java.io.File
import java.util.concurrent.Executors

/** Listens for the desk's export, downloads it and hands it to the system's share sheet with a read grant. */
class ExportSharer(private val activity: Activity) {
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()

    /** Formats being downloaded, so that a second tap does not open a second sheet. Main thread only. */
    private val loading = mutableSetOf<ExportFormat>()

    /** Adds the listener to [view], for the paired origin only. Needs `WEB_MESSAGE_LISTENER`. */
    fun listen(view: WebView, pairing: Pairing) {
        WebViewCompat.addWebMessageListener(
            view,
            ExportRequest.LISTENER_NAME,
            setOf(pairing.server),
        ) { _, message, sourceOrigin, isMainFrame, _ ->
            val format = ExportRequest.format(pairing.server, sourceOrigin.toString(), isMainFrame, message.data)
                ?: return@addWebMessageListener
            if (!pairing.isSignedIn) {
                say(R.string.pdf_no_token)
                return@addWebMessageListener
            }
            if (!loading.add(format)) return@addWebMessageListener
            io.execute {
                val file = ExportDownload(pairing.server, pairing.token).fetch(format, activity.cacheDir)
                main.post {
                    loading.remove(format)
                    // Left or paired anew while it was loading.
                    if (activity.isDestroyed || !view.isAttachedToWindow) return@post
                    if (file == null) say(R.string.export_failed) else share(file, format)
                }
            }
        }
    }

    private fun share(file: File, format: ExportFormat) {
        val uri = SharedCache.uri(activity, file)
        val send = Intent(Intent.ACTION_SEND)
            .setType(format.mimeType)
            .putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        // The chooser passes the grant on only for what is in the clip data.
        send.clipData = ClipData.newRawUri(file.name, uri)
        activity.startActivity(Intent.createChooser(send, file.name))
    }

    private fun say(text: Int) = Toast.makeText(activity, text, Toast.LENGTH_LONG).show()

    fun shutdown() = io.shutdown()
}
