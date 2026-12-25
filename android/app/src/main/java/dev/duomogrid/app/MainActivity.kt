package dev.duomogrid.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.drawable.ColorDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.View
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
import androidx.core.view.WindowCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.util.concurrent.Executors

/**
 * The host: the desk from the user's own server in a WebView, or the pairing screen when the app is not paired.
 * Opening it, or coming back to the desk, also sends whatever waits in the outbox.
 */
class MainActivity : Activity() {
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    private lateinit var store: PairingStore
    private val files = FileChooser(this)
    private val pdfs = PdfOpener(this)
    private var web: WebView? = null
    private var pairFailureNotice: String? = null

    /** The listing to show, from the share sheet's "Open the listing". Kept across the reload after sign-in. */
    private var listingId: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = PairingStore(this)
        val cache = cacheDir
        io.execute { SharedCache.prune(cache) }
        listingId = intent.getStringExtra(DeskLink.EXTRA_LISTING_ID)
        val pairing = store.load()
        if (pairing == null) showPairing(null) else showDesk(pairing)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // A launcher tap on a running app carries no id and must leave the desk as it is.
        val id = intent.getStringExtra(DeskLink.EXTRA_LISTING_ID) ?: return
        // A recreation (dark mode, font size) reads the intent again, so it must carry this id.
        setIntent(intent)
        listingId = id
        // A new WebView, so the desk loads the listing that was just saved.
        store.load()?.let { showDesk(it) }
    }

    /** A launcher tap on a running app reloads nothing, so the outbox is flushed on every return to the desk. */
    override fun onRestart() {
        super.onRestart()
        // Not from the pairing screen: a token that is about to be replaced would get the queued listings rejected.
        if (web != null) store.load()?.let(::flushOutbox)
    }

    override fun onPause() {
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onDestroy() {
        dropWeb()
        io.shutdown()
        pdfs.shutdown()
        super.onDestroy()
    }

    @Deprecated("startActivityForResult is fine for a plain Activity.")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (!files.onResult(requestCode, resultCode, data)) {
            @Suppress("DEPRECATION")
            super.onActivityResult(requestCode, resultCode, data)
        }
    }

    @Deprecated("Activity.onBackPressed is fine for a plain Activity on API 29+.")
    override fun onBackPressed() {
        val view = web
        if (view != null && view.canGoBack()) view.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }

    /** WebView.destroy() must follow removal from the view hierarchy, or it leaks the renderer. */
    private fun dropWeb() {
        val view = web ?: return
        files.cancel()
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
        // The pairing screen is the app's own: it follows the phone.
        paintBars(getColor(R.color.sheet))
        root.addView(TextView(this).apply {
            text = getString(R.string.pair_title)
            textSize = 22f
        })
        root.addView(TextView(this).apply {
            text = getString(R.string.pair_explanation)
            setPadding(0, dp(8), 0, dp(16))
        })
        val serverField = EditText(this).apply {
            hint = getString(R.string.pair_server_hint)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            isSingleLine = true
            setText(current?.server.orEmpty())
        }
        val tokenField = EditText(this).apply {
            hint = getString(R.string.pair_token_hint)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            isSingleLine = true
        }
        val status = TextView(this).apply { setPadding(0, dp(12), 0, 0) }
        root.addView(serverField, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        root.addView(tokenField, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        root.addView(button(getString(R.string.pair_button)) {
            val server = Origins.pairable(serverField.text.toString())
            val token = tokenField.text.toString().trim()
            if (server == null) {
                status.setText(R.string.pair_bad_address)
            } else {
                // A new pairing: the old origin's desk must not keep the old token or sign-in cookies.
                WebStorage.getInstance().deleteAllData()
                CookieManager.getInstance().removeAllCookies(null)
                pairFailureNotice = null
                val pairing = Pairing(server, token)
                store.save(pairing)
                showDesk(pairing)
            }
        })
        if (current != null) root.addView(button(getString(R.string.pair_cancel)) { showDesk(current) })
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
        val host = TextView(this).apply {
            text = Uri.parse(pairing.server).host ?: pairing.server
            isSingleLine = true
        }
        bar.addView(host, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { gravity = android.view.Gravity.CENTER_VERTICAL })
        bar.addView(button(getString(R.string.pair_open)) { showPairing(pairing) })
        root.addView(bar, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))

        val notice = TextView(this).apply {
            setPadding(dp(12), dp(4), dp(12), dp(8))
            val savedNotice = if (!pairing.isSignedIn) pairFailureNotice else null
            text = savedNotice
            visibility = if (savedNotice != null) View.VISIBLE else View.GONE
        }
        root.addView(notice, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))

        // The area around the desk: its theme colour while it has one, the phone's sheet otherwise.
        fun paintDesk(themeColor: Int?) {
            val background = themeColor ?: getColor(R.color.sheet)
            paintBars(background)
            val ink = getColor(if (ThemeColor.needsDarkIcons(background)) R.color.ink_on_light else R.color.ink_on_dark)
            host.setTextColor(ink)
            notice.setTextColor(ink)
        }
        paintDesk(null)

        val documentStart = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
        val webMessageListener = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
        var pairTriedThisPage = false
        val view = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webChromeClient = files.client(pairing.server)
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

                override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                    pairTriedThisPage = false
                    if (!Origins.same(url, pairing.server)) paintDesk(null)
                }

                override fun onPageFinished(view: WebView, url: String) {
                    if (webMessageListener && !documentStart && Origins.same(url, pairing.server)) {
                        view.evaluateJavascript(DeskTheme.SCRIPT, null)
                    }
                    if (pairing.isSignedIn) {
                        if (!documentStart && Origins.same(url, pairing.server)) {
                            view.evaluateJavascript(DeskToken.afterLoadScript(pairing.token), null)
                        }
                        return
                    }
                    if (webMessageListener && pairFailureNotice == null && !pairTriedThisPage &&
                        Origins.same(url, pairing.server)
                    ) {
                        pairTriedThisPage = true
                        view.evaluateJavascript(DeskPair.SCRIPT, null)
                    }
                }
            }
        }
        if (pairing.isSignedIn && documentStart) {
            // Runs before the desk's own scripts, and only on the paired origin.
            WebViewCompat.addDocumentStartJavaScript(view, DeskToken.documentStartScript(pairing.token), setOf(pairing.server))
        }
        if (!pairing.isSignedIn) {
            if (!webMessageListener) {
                val msg = getString(R.string.pair_no_listener)
                pairFailureNotice = msg
                notice.text = msg
                notice.visibility = View.VISIBLE
            } else {
                // Exposed only to the paired origin; never to a third-party sign-in site.
                WebViewCompat.addWebMessageListener(
                    view,
                    DeskPair.LISTENER_NAME,
                    setOf(pairing.server),
                ) { _, message, sourceOrigin, isMainFrame, _ ->
                    if (!isMainFrame || !Origins.same(sourceOrigin.toString(), pairing.server)) return@addWebMessageListener
                    if (pairFailureNotice != null || isDestroyed) return@addWebMessageListener
                    val raw = message.data ?: return@addWebMessageListener
                    when (val result = PairResult.parse(raw)) {
                        is PairResult.Token -> {
                            pairFailureNotice = null
                            val updated = Pairing(pairing.server, result.value)
                            store.save(updated)
                            showDesk(updated)
                        }
                        is PairResult.Failed -> {
                            val msg = result.status?.let { getString(R.string.pair_no_token_status, it) }
                                ?: getString(R.string.pair_no_token)
                            pairFailureNotice = msg
                            notice.text = msg
                            notice.visibility = View.VISIBLE
                        }
                    }
                }
            }
        }
        if (webMessageListener) {
            pdfs.listen(view, pairing)
            // Exposed only to the paired origin: no other page can colour the app's bars.
            WebViewCompat.addWebMessageListener(view, DeskTheme.LISTENER_NAME, setOf(pairing.server)) {
                    _, message, sourceOrigin, isMainFrame, _ ->
                if (!isMainFrame || !Origins.same(sourceOrigin.toString(), pairing.server)) return@addWebMessageListener
                if (isDestroyed || web !== view) return@addWebMessageListener
                paintDesk(ThemeColor.parse(message.data))
            }
            if (documentStart) WebViewCompat.addDocumentStartJavaScript(view, DeskTheme.SCRIPT, setOf(pairing.server))
        }
        dropWeb()
        web = view
        root.addView(view, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        setContentView(root)
        view.loadUrl(DeskLink.url(pairing.server, listingId))
        flushOutbox(pairing)
    }

    /**
     * Colours the status and navigation bar areas and picks dark or light icons for them. From Android 15 the bars
     * are transparent and the window's background is what shows; before that the bar colours do.
     */
    @Suppress("DEPRECATION")
    private fun paintBars(color: Int) {
        window.setBackgroundDrawable(ColorDrawable(color))
        window.statusBarColor = color
        window.navigationBarColor = color
        val darkIcons = ThemeColor.needsDarkIcons(color)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = darkIcons
            isAppearanceLightNavigationBars = darkIcons
        }
    }

    private fun flushOutbox(pairing: Pairing) {
        if (!pairing.isSignedIn) return
        val outbox = Outbox.at(PairingStore.outboxFile(this))
        io.execute {
            val report = outbox.flush(pairing, ServerSink(pairing.server, { pairing.token }))
            val message = report.summary(this) ?: return@execute
            main.post { if (!isDestroyed) Toast.makeText(this, message, Toast.LENGTH_LONG).show() }
        }
    }
}
