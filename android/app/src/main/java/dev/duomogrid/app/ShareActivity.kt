package dev.duomogrid.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import java.util.concurrent.Executors

/**
 * The share target. Takes the first URL out of a shared text, loads it in a visible, interactive WebView (so the
 * user can decline cookies or solve a slider), runs the repo's unchanged `extension/extract.js` on it, and saves
 * `result.listing` through [ServerSink], with the [Outbox] behind it.
 */
class ShareActivity : Activity() {
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    private val session = CaptureSession(clock = SystemClock::elapsedRealtime)
    private val tick = Runnable { loopTick() }

    private lateinit var status: TextView
    private lateinit var capture: Button
    private lateinit var web: WebView
    private var pairing: Pairing? = null

    private val extractSource by lazy { assets.open("extract.js").bufferedReader().use { it.readText() } }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        buildUi()
        handle(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handle(intent)
    }

    override fun onDestroy() {
        main.removeCallbacks(tick)
        web.destroy()
        io.shutdown()
        super.onDestroy()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun buildUi() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            fitsSystemWindows = true
        }
        val top = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(dp(12), dp(4), dp(4), dp(4))
        }
        status = TextView(this).apply { textSize = 14f }
        top.addView(status, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply {
            gravity = android.view.Gravity.CENTER_VERTICAL
        })
        capture = button("Capture") { manualCapture() }
        top.addView(capture)
        top.addView(button("Done") { finish() })
        root.addView(top, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))

        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    // Keep http(s) in this WebView; a portal's app links (intent://, market://) go nowhere.
                    val scheme = request.url.scheme?.lowercase()
                    return scheme != "http" && scheme != "https"
                }

                override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                    session.onPageStarted()
                }

                override fun onPageFinished(view: WebView, url: String) {
                    // Fires several times per load. Only the first call of a navigation, with no loop running,
                    // starts one; every later call is ignored.
                    if (session.onPageFinished()) loopTick()
                }
            }
        }
        root.addView(web, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        setContentView(root)
    }

    private fun handle(intent: Intent) {
        main.removeCallbacks(tick)
        session.reset()
        if (intent.action != Intent.ACTION_SEND) {
            show("Share an exposé from ImmoScout24, Immowelt, baupilot.com or the browser to save it.")
            return
        }
        // Read per share: the activity is reused (singleTop), and the user may have paired again since.
        pairing = PairingStore(this).load()
        val current = pairing
        if (current == null) {
            show("DuomoGrid is not paired yet. Open the DuomoGrid app, enter your server and token, then share again.")
            capture.isEnabled = false
            return
        }
        if (!current.isSignedIn) {
            show(PairingStore.NOT_SIGNED_IN)
            capture.isEnabled = false
            return
        }
        flushOutbox(current)
        // Only EXTRA_TEXT. EXTRA_SUBJECT / EXTRA_TITLE can be a bot-check page's title, ClipData a preview image.
        val url = ShareText.firstUrl(intent.getStringExtra(Intent.EXTRA_TEXT))
        if (url == null) {
            show("The shared text has no link to an exposé.")
            capture.isEnabled = false
            return
        }
        capture.isEnabled = true
        show("Loading the exposé…")
        web.loadUrl(url)
    }

    private fun loopTick() {
        if (!session.isLooping) return
        if (!session.beginEvaluation()) {
            act(session.onTickSkipped())
            return
        }
        evaluate(manual = false)
    }

    private fun manualCapture() {
        if (!session.beginEvaluation()) {
            show("Reading the page…")
            return
        }
        evaluate(manual = true)
    }

    private fun evaluate(manual: Boolean) {
        val load = session.load
        web.evaluateJavascript(Extracted.script(extractSource)) { raw ->
            act(session.onResult(load, Extracted.fromEvaluation(raw), manual))
        }
    }

    private fun act(next: CaptureSession.Next) {
        when (next) {
            is CaptureSession.Next.Save -> {
                main.removeCallbacks(tick)
                capture.isEnabled = false
                save(next.ready)
            }
            is CaptureSession.Next.RetryIn -> {
                show("Waiting for the exposé… If the page asks, decline cookies or solve the check.")
                // At most one pending tick, ever.
                main.removeCallbacks(tick)
                main.postDelayed(tick, next.delayMillis)
            }
            is CaptureSession.Next.GaveUp ->
                show("Not saved: ${next.reason}\nDeal with anything in the page, then tap Capture.")
            is CaptureSession.Next.Refused -> show("Not saved: ${next.reason}")
            CaptureSession.Next.Ignore -> Unit
        }
    }

    private fun save(ready: Extracted.Ready) {
        val current = pairing ?: return
        if (!current.isSignedIn) {
            show(PairingStore.NOT_SIGNED_IN)
            return
        }
        val load = session.load
        val summary = "${ready.title}\n${euros(ready.priceEur)}${if (ready.isRent) " cold rent" else ""}"
        show("Saving…\n$summary")
        val body = ready.listing.toString()
        val outbox = Outbox.at(PairingStore.outboxFile(this))
        io.execute {
            val result = outbox.submit(body, ServerSink(current.server, { current.token }))
            main.post {
                if (isDestroyed || load != session.load) return@post
                when (result) {
                    is SaveResult.Saved -> show("${if (result.created) "Saved" else "Updated"}\n$summary")
                    is SaveResult.Retry ->
                        show("Queued: ${result.reason} It is sent on the next launch or share.\n$summary")
                    is SaveResult.Rejected -> {
                        session.onSaveRejected()
                        capture.isEnabled = true
                        show("Not saved: ${result.message}")
                    }
                }
            }
        }
    }

    private fun flushOutbox(pairing: Pairing) {
        if (!pairing.isSignedIn) return
        val outbox = Outbox.at(PairingStore.outboxFile(this))
        io.execute {
            val message = outbox.flush(pairing, ServerSink(pairing.server, { pairing.token })).summary() ?: return@execute
            main.post { if (!isDestroyed) android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_LONG).show() }
        }
    }

    private fun show(text: String) {
        status.text = text
    }
}
