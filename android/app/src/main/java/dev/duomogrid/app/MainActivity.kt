package dev.duomogrid.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.drawable.ColorDrawable
import android.net.Uri
import android.net.http.SslError
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.core.view.WindowCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.util.concurrent.Executors

/**
 * The host: the desk from the user's own server in a WebView, or the setup screens ([SetupScreens])
 * when the app is not paired.
 * Opening it, or coming back to the desk, also sends whatever waits in the outbox.
 */
class MainActivity : Activity() {
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    /** The setup's server checks, apart from [io] so that a slow one holds up nothing else. */
    private val checks = Executors.newCachedThreadPool()
    private var setup: Setup? = null
    private lateinit var store: PairingStore
    private val files = FileChooser(this)
    private val pdfs = PdfOpener(this)
    private val exports = ExportSharer(this)
    private var web: WebView? = null
    private var pairFailureNotice: String? = null

    /** The desk's bar, which only exists while [web] does. */
    private var bar = DeskBar(hasListener = false)
    private var barView: View? = null
    private val barDue = Runnable { showBar() }

    /** Answers the desk again while it is on screen. */
    private var answerDesk: () -> Unit = {}
    private var unwatchOutbox: () -> Unit = {}

    /** The listing to show, from the share sheet's "Open the listing". Kept across the reload after sign-in. */
    private var listingId: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = PairingStore(this)
        val cache = cacheDir
        io.execute { SharedCache.prune(cache) }
        listingId = intent.getStringExtra(DeskLink.EXTRA_LISTING_ID)
        // Shares and flushes change the outbox, and the desk shows how many wait.
        unwatchOutbox = Outbox.at(PairingStore.outboxFile(this)).watch { main.post { answerDesk() } }
        val pairing = store.load()
        val restored = savedInstanceState?.let(::restoredSetup)
        if (pairing == null || restored != null) showSetup(pairing, restored) else showDesk(pairing)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        val saved = setup?.saved() ?: return
        outState.putString(STATE_STEP, saved.step.name)
        outState.putString(STATE_ADDRESS, saved.address)
        outState.putString(STATE_TOKEN_ORIGIN, saved.tokenOrigin)
        outState.putBoolean(STATE_TOKEN_INSTEAD, saved.tokenInstead)
    }

    private fun restoredSetup(state: Bundle): SavedSetup? {
        val step = SetupStep.entries.firstOrNull { it.name == state.getString(STATE_STEP) } ?: return null
        return SavedSetup(
            step,
            state.getString(STATE_ADDRESS).orEmpty(),
            state.getString(STATE_TOKEN_ORIGIN).orEmpty(),
            state.getBoolean(STATE_TOKEN_INSTEAD),
        )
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
        // Not from the setup screens: a token that is about to be replaced would get the queued listings rejected.
        if (setup == null) store.load()?.let(::flushOutbox)
    }

    override fun onPause() {
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onDestroy() {
        unwatchOutbox()
        dropSetup()
        dropWeb()
        io.shutdown()
        checks.shutdown()
        pdfs.shutdown()
        exports.shutdown()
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
        if (setup?.back() == true) return
        val view = web
        if (view != null && view.canGoBack()) view.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }

    /** WebView.destroy() must follow removal from the view hierarchy, or it leaks the renderer. */
    private fun dropWeb() {
        val view = web ?: return
        files.cancel()
        main.removeCallbacks(barDue)
        barView = null
        answerDesk = {}
        (view.parent as? ViewGroup)?.removeView(view)
        view.destroy()
        web = null
    }

    private fun showBar() {
        val view = barView ?: return
        val now = SystemClock.elapsedRealtime()
        view.visibility = if (bar.visible(now)) View.VISIBLE else View.GONE
        main.removeCallbacks(barDue)
        bar.dueIn(now)?.let { main.postDelayed(barDue, it) }
    }

    private fun updateBar(next: DeskBar) {
        bar = next
        showBar()
    }

    /** In place of a page that did not load. [retry] is the address to try again. */
    private fun showUnreachable(pairing: Pairing, retry: String?) {
        dropWeb()
        paintBars(getColor(R.color.sheet))
        setContentView(R.layout.activity_unreachable)
        padForInsets(findViewById(R.id.setup_root))
        findViewById<TextView>(R.id.host).text = hostOf(pairing)
        findViewById<Button>(R.id.submit).setOnClickListener {
            showDesk(pairing, retry)
        }
        findViewById<Button>(R.id.change_connection).setOnClickListener { showSetup(pairing) }
    }

    private fun hostOf(pairing: Pairing) = Uri.parse(pairing.server).host ?: pairing.server

    /** The welcome, server and token screens in place of the desk. [current] is the pairing they may replace. */
    private fun showSetup(current: Pairing?, restored: SavedSetup? = null) {
        dropSetup()
        dropWeb()
        // The setup screens are the app's own: they follow the phone, and make room for the keyboard.
        paintBars(getColor(R.color.sheet))
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        val screens = SetupScreens(this)
        val next = Setup(
            paired = current,
            restored = restored,
            check = ServerCheck(),
            background = checks,
            main = { main.post(it) },
            onChange = { setup?.let(screens::render) },
            onPaired = ::connected,
            onCancel = { current?.let(::showDesk) },
        )
        setup = next
        screens.render(next)
    }

    private fun dropSetup() {
        setup?.close()
        setup = null
    }

    private fun connected(pairing: Pairing, clearWebData: Boolean) {
        if (clearWebData) {
            // Another server: its desk must not find the old one's token or sign-in cookies.
            WebStorage.getInstance().deleteAllData()
            CookieManager.getInstance().removeAllCookies(null)
        }
        pairFailureNotice = null
        store.save(pairing)
        showDesk(pairing)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun showDesk(pairing: Pairing, url: String? = null) {
        dropSetup()
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_UNSPECIFIED)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            fitsSystemWindows = true
        }
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(dp(12), 0, dp(4), 0)
        }
        val host = TextView(this).apply {
            text = hostOf(pairing)
            isSingleLine = true
        }
        header.addView(host, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { gravity = android.view.Gravity.CENTER_VERTICAL })
        header.addView(button(getString(R.string.connection_open)) { showSetup(pairing) })
        root.addView(header, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))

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
        val address = url ?: DeskLink.url(pairing.server, listingId)
        // Where the main frame is heading, to tell its certificate error from that of something on the page.
        var heading = address
        fun paired(page: String?) = Origins.same(page, pairing.server)
        var answerDeskWith: () -> Unit = {}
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
                        heading = request.url.toString()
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
                    if (!paired(url)) paintDesk(null)
                    url?.let { heading = it }
                    if (web === view) updateBar(bar.started(paired(url), SystemClock.elapsedRealtime()))
                }

                override fun onPageCommitVisible(view: WebView, url: String) {
                    if (web === view) updateBar(bar.shown(paired(url)))
                }

                // An answer with an HTTP status is a page of its own and does not come here.
                override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                    if (request.isForMainFrame) unreachable(view, request.url.toString())
                }

                override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                    handler.cancel()
                    if (paired(error.url) || Origins.same(error.url, heading)) unreachable(view, error.url)
                }

                private fun unreachable(view: WebView, failed: String) {
                    // Not the WebView's own error page, not even for a frame. It is destroyed outside its callback.
                    view.visibility = View.INVISIBLE
                    // The desk is at the root; anything else (a sign-in callback) is not worth loading again.
                    val retry = failed.takeIf { paired(it) && Uri.parse(it).path.orEmpty() in setOf("", "/") }
                    main.post { if (!isDestroyed && web === view) showUnreachable(pairing, retry) }
                }

                override fun onPageFinished(view: WebView, url: String) {
                    if (web === view) updateBar(bar.finished(paired(url), SystemClock.elapsedRealtime()))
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
                            updateBar(bar.copy(notice = true))
                        }
                    }
                }
            }
        }
        if (webMessageListener) {
            val version = packageManager.getPackageInfo(packageName, 0).versionName.orEmpty()
            val outbox = Outbox.at(PairingStore.outboxFile(this))
            var deskReady = false
            fun answer() {
                if (isDestroyed || web !== view || !deskReady || !paired(view.url)) return
                view.evaluateJavascript(DeskApp.script(pairing.server, version, outbox.count()), null)
            }
            // Exposed only to the paired origin: no other page can ask, or be answered.
            WebViewCompat.addWebMessageListener(view, DeskApp.LISTENER_NAME, setOf(pairing.server)) {
                    _, message, sourceOrigin, isMainFrame, _ ->
                if (!isMainFrame || !paired(sourceOrigin.toString())) return@addWebMessageListener
                if (isDestroyed || web !== view) return@addWebMessageListener
                val said = DeskApp.parse(message.data) ?: return@addWebMessageListener
                updateBar(bar.said(said))
                when (said) {
                    DeskMessage.READY -> {
                        deskReady = true
                        answer()
                    }
                    DeskMessage.GATE -> deskReady = false
                    // Not from within the callback of the WebView this destroys.
                    DeskMessage.CHANGE_CONNECTION -> main.post {
                        if (!isDestroyed && web === view) showSetup(pairing)
                    }
                }
            }
            answerDeskWith = ::answer
            pdfs.listen(view, pairing)
            exports.listen(view, pairing)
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
        barView = header
        answerDesk = answerDeskWith
        bar = DeskBar(hasListener = webMessageListener, notice = notice.visibility == View.VISIBLE)
        updateBar(bar.started(paired = true, now = SystemClock.elapsedRealtime()))
        view.loadUrl(address)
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

    private companion object {
        const val STATE_STEP = "setup.step"
        const val STATE_ADDRESS = "setup.address"
        const val STATE_TOKEN_ORIGIN = "setup.tokenOrigin"
        const val STATE_TOKEN_INSTEAD = "setup.tokenInstead"
    }
}
