package dev.duomogrid.app

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import android.widget.Toast
import androidx.webkit.WebViewCompat
import java.util.concurrent.Executors

/** Listens for the desk's "open this PDF", downloads it and hands it to a PDF app with a read grant. */
class PdfOpener(private val activity: Activity) {
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()

    /** Paths being downloaded, so that a second tap does not open the file twice. Main thread only. */
    private val loading = mutableSetOf<String>()

    /** Adds the listener to [view], for the paired origin only. Needs `WEB_MESSAGE_LISTENER`. */
    fun listen(view: WebView, pairing: Pairing) {
        WebViewCompat.addWebMessageListener(
            view,
            PdfRequest.LISTENER_NAME,
            setOf(pairing.server),
        ) { _, message, sourceOrigin, isMainFrame, _ ->
            val path = message.data ?: return@addWebMessageListener
            val id = PdfRequest.attachmentId(pairing.server, sourceOrigin.toString(), isMainFrame, path)
                ?: return@addWebMessageListener
            if (!pairing.isSignedIn) {
                say(R.string.pdf_no_token)
                return@addWebMessageListener
            }
            if (!loading.add(path)) return@addWebMessageListener
            io.execute {
                val file = PdfDownload(pairing.server, pairing.token).fetch(path, id, activity.cacheDir)
                main.post {
                    loading.remove(path)
                    // Left or paired anew while it was loading.
                    if (activity.isDestroyed || !view.isAttachedToWindow) return@post
                    if (file == null) say(R.string.pdf_failed) else show(SharedCache.uri(activity, file))
                }
            }
        }
    }

    private fun show(uri: android.net.Uri) {
        try {
            activity.startActivity(
                Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/pdf")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),
            )
        } catch (e: ActivityNotFoundException) {
            say(R.string.pdf_no_app)
        }
    }

    private fun say(text: Int) = Toast.makeText(activity, text, Toast.LENGTH_LONG).show()

    fun shutdown() = io.shutdown()
}
