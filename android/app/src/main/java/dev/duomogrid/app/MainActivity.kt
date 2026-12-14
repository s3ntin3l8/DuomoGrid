package dev.duomogrid.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.util.concurrent.Executors

/**
 * The host: the desk from the user's own server in a WebView, or the pairing screen when the app is not paired.
 * Opening it also sends whatever waits in the outbox.
 */
class MainActivity : Activity() {
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    private lateinit var store: PairingStore
    private var web: WebView? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = PairingStore(this)
        val pairing = store.load()
        if (pairing == null) showPairing(null) else showDesk(pairing)
    }

    override fun onPause() {
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onDestroy() {
        dropWeb()
        io.shutdown()
        super.onDestroy()
    }

    @Deprecated("Activity.onBackPressed is fine for a plain Activity on API 29+.")
    override fun onBackPressed() {
        val view = web
        if (view != null && view.canGoBack()) view.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }

    /** WebView.destroy() must follow removal from the view hierarchy, or it leaks the renderer. */
    private fun dropWeb() {
        val view = web ?: return
        (view.parent as? ViewGroup)?.removeView(view)
        view.destroy()
        web = null
    }

    private fun showPairing(current: Pairing?) {
        dropWeb()
        // fitsSystemWindows replaces a view's own padding with the insets, so the padding sits on an inner layout.
        val frame = LinearLayout(this).apply { fitsSystemWindows = true }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(24), dp(24), dp(24))
        }
        frame.addView(root, LinearLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        root.addView(TextView(this).apply {
            text = "Pair DuomoGrid"
            textSize = 22f
        })
        root.addView(TextView(this).apply {
            text = "Enter your DuomoGrid server and its ingest token (INGEST_TOKEN). " +
                "The token is kept encrypted on this phone and is sent only to this server."
            setPadding(0, dp(8), 0, dp(16))
        })
        val serverField = EditText(this).apply {
            hint = "https://duomogrid.example.org"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            isSingleLine = true
            setText(current?.server.orEmpty())
        }
        val tokenField = EditText(this).apply {
            hint = "Ingest token"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            isSingleLine = true
        }
        val status = TextView(this).apply { setPadding(0, dp(12), 0, 0) }
        root.addView(serverField, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        root.addView(tokenField, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        root.addView(button("Pair") {
            val server = Origins.pairable(serverField.text.toString())
            val token = tokenField.text.toString().trim()
            when {
                server == null -> status.text =
                    "Enter the server's https address without a path, for example https://duomogrid.example.org."
                token.isEmpty() -> status.text = "Enter the ingest token."
                else -> {
                    // A new pairing: the old origin's desk must not keep the old token or sign-in cookies.
                    WebStorage.getInstance().deleteAllData()
                    CookieManager.getInstance().removeAllCookies(null)
                    val pairing = Pairing(server, token)
                    store.save(pairing)
                    showDesk(pairing)
                }
            }
        })
        if (current != null) root.addView(button("Cancel") { showDesk(current) })
        root.addView(status)
        setContentView(frame)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun showDesk(pairing: Pairing) {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            fitsSystemWindows = true
        }
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(dp(12), 0, dp(4), 0)
        }
        bar.addView(TextView(this).apply {
            text = Uri.parse(pairing.server).host ?: pairing.server
            isSingleLine = true
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { gravity = android.view.Gravity.CENTER_VERTICAL })
        bar.addView(button("Pairing") { showPairing(pairing) })
        root.addView(bar, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))

        val documentStart = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
        val view = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    if (!request.isForMainFrame) return false
                    if (!DeskNavigation.opensOutside(
                            pairing.server,
                            view.url,
                            request.url.toString(),
                            request.isRedirect,
                        )
                    ) {
                        return false
                    }
                    // A portal link, or a non-http(s) scheme: the system browser, never this WebView (and never the token).
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, request.url).addCategory(Intent.CATEGORY_BROWSABLE))
                    } catch (e: Exception) {
                        // No app can open it.
                    }
                    return true
                }

                override fun onPageFinished(view: WebView, url: String) {
                    if (!documentStart && Origins.same(url, pairing.server)) {
                        view.evaluateJavascript(DeskToken.afterLoadScript(pairing.token), null)
                    }
                }
            }
        }
        if (documentStart) {
            // Runs before the desk's own scripts, and only on the paired origin.
            WebViewCompat.addDocumentStartJavaScript(view, DeskToken.documentStartScript(pairing.token), setOf(pairing.server))
        }
        dropWeb()
        web = view
        root.addView(view, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        setContentView(root)
        view.loadUrl(pairing.server + "/")
        flushOutbox(pairing)
    }

    private fun flushOutbox(pairing: Pairing) {
        val outbox = Outbox.at(PairingStore.outboxFile(this))
        io.execute {
            val report = outbox.flush(ServerSink(pairing.server, { pairing.token }))
            val message = report.summary() ?: return@execute
            main.post { if (!isDestroyed) Toast.makeText(this, message, Toast.LENGTH_LONG).show() }
        }
    }
}
