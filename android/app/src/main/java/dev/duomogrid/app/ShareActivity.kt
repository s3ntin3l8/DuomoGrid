package dev.duomogrid.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.HapticFeedbackConstants
import android.view.View
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.TextView
import android.widget.Toast
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * The share target. Takes the first URL out of a shared text, loads it in a visible, interactive WebView (so the
 * user can decline cookies or solve a slider), runs the repo's unchanged `extension/extract.js` on it, and saves
 * `result.listing` through [ServerSink], with the [Outbox] behind it. A sheet over the page says what happened.
 *
 * On a baupilot.com development-area page it runs `duomoExtractArea` instead and saves the available plots one after
 * another, only after **Save N plots** is pressed. Leaving the screen ends the run; the unsent plots stay queued.
 */
class ShareActivity : Activity() {
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    /** The photo and the budget of the saved sheet, apart from [io] so neither delays a save. */
    private val extras = Executors.newSingleThreadExecutor()
    private val session = CaptureSession(clock = SystemClock::elapsedRealtime)
    private val tick = Runnable { loopTick() }

    private lateinit var sheet: ShareSheet
    private lateinit var address: TextView
    private lateinit var web: WebView
    private var pairing: Pairing? = null
    private var state: SheetState = SheetState.Working()
    /** The captured listing and its JSON body, from the moment it is read. */
    private var captured: Pair<ListingCard, String>? = null
    private var photo: Bitmap? = null
    /** The area on offer, until its plots are sent. */
    private var area: Extracted.Area? = null
    /** Set to true to end the running plot save; a new one for every press. */
    private var leftRun = AtomicBoolean()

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

    override fun onStop() {
        leftRun.set(true)
        super.onStop()
    }

    override fun onDestroy() {
        main.removeCallbacks(tick)
        web.destroy()
        io.shutdown()
        extras.shutdown()
        super.onDestroy()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun buildUi() {
        setContentView(R.layout.activity_share)
        sheet = ShareSheet(this)
        address = findViewById(R.id.address)
        findViewById<View>(R.id.cancel).setOnClickListener { finish() }
        sheet.back.setOnClickListener { finish() }
        sheet.readAgain.setOnClickListener { manualCapture() }
        sheet.tryNow.setOnClickListener { tryNow() }
        sheet.savePlots.setOnClickListener { savePlots() }
        sheet.open.setOnClickListener { openListing() }

        web = findViewById<WebView>(R.id.web).apply {
            // A long press must not vibrate: only a successful save does.
            isHapticFeedbackEnabled = false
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
    }

    private fun handle(intent: Intent) {
        main.removeCallbacks(tick)
        session.reset()
        leftRun.set(true)
        area = null
        captured = null
        photo = null
        sheet.setThumbnail(null)
        address.text = ""
        if (intent.action != Intent.ACTION_SEND) {
            show(SheetState.Blocked(SheetState.Why.NOT_A_SHARE))
            return
        }
        // Read per share: the activity is reused (singleTop), and the user may have paired again since.
        pairing = PairingStore(this).load()
        val blocked = SheetState.forPairing(pairing)
        val current = pairing
        if (blocked != null || current == null) {
            show(blocked ?: SheetState.Blocked(SheetState.Why.NOT_PAIRED))
            return
        }
        flushOutbox(current)
        // Only EXTRA_TEXT. EXTRA_SUBJECT / EXTRA_TITLE can be a bot-check page's title, ClipData a preview image.
        val url = ShareText.firstUrl(intent.getStringExtra(Intent.EXTRA_TEXT))
        if (url == null) {
            show(SheetState.Blocked(SheetState.Why.NO_LINK))
            return
        }
        address.text = url.substringAfter("://").removePrefix("www.")
        show(SheetState.Working())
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
        if (!session.beginEvaluation()) return
        show(SheetState.Working())
        evaluate(manual = true)
    }

    private fun evaluate(manual: Boolean) {
        val load = session.load
        web.evaluateJavascript(Extracted.script(extractSource)) { raw ->
            act(session.onResult(load, Extracted.fromEvaluation(raw), manual))
        }
    }

    private fun act(next: CaptureSession.Next) {
        SheetState.forNext(next)?.let(::show)
        when (next) {
            is CaptureSession.Next.Save -> {
                main.removeCallbacks(tick)
                save(next.ready)
            }
            is CaptureSession.Next.Offer -> {
                main.removeCallbacks(tick)
                area = next.area
            }
            is CaptureSession.Next.Report -> {
                main.removeCallbacks(tick)
                report(next.gone)
            }
            is CaptureSession.Next.RetryIn -> {
                // At most one pending tick, ever.
                main.removeCallbacks(tick)
                main.postDelayed(tick, next.delayMillis)
            }
            is CaptureSession.Next.GaveUp, is CaptureSession.Next.Refused, CaptureSession.Next.Ignore -> Unit
        }
    }

    private fun save(ready: Extracted.Ready) {
        val current = pairing ?: return
        SheetState.forPairing(current)?.let {
            show(it)
            return
        }
        val load = session.load
        val card = ListingCard.from(ready)
        val body = ready.listing.toString()
        captured = card to body
        show(SheetState.Working(saving = true))
        loadPhoto(card, load)
        val outbox = Outbox.at(PairingStore.outboxFile(this))
        io.execute {
            val result = outbox.submit(body, ServerSink(current.server, { current.token }))
            val waiting = outbox.pending().size
            main.post {
                if (isDestroyed || load != session.load) return@post
                finishSave(result, card, waiting, current, load)
            }
        }
    }

    /** On [io] behind the flush, so a queued save of this listing cannot arrive after the report and clear it. */
    private fun report(gone: Extracted.Gone) {
        val current = pairing ?: return
        SheetState.forPairing(current)?.let {
            show(it)
            return
        }
        val load = session.load
        io.execute {
            val result = ServerSink(current.server, { current.token }).reportOffline(gone.identity)
            main.post {
                if (isDestroyed || load != session.load) return@post
                if (result !is SaveResult.Saved) session.onSaveRejected()
                show(SheetState.forReport(result, gone.reason))
                if (result is SaveResult.Saved) vibrate()
            }
        }
    }

    private fun savePlots() {
        val current = pairing ?: return
        val found = area ?: return
        area = null
        val load = session.load
        val bodies = found.listings.map { it.toString() }
        val left = AtomicBoolean()
        leftRun = left
        show(SheetState.SavingPlots(found.title, 1, bodies.size))
        val outbox = Outbox.at(PairingStore.outboxFile(this))
        val app = applicationContext
        io.execute {
            val report = outbox.submitAll(bodies, ServerSink(current.server, { current.token }), left::get) { number ->
                main.post {
                    if (isDestroyed || load != session.load) return@post
                    show(SheetState.SavingPlots(found.title, number, bodies.size))
                }
            }
            main.post {
                val gone = isDestroyed || load != session.load
                // The screen may be gone by now, so what was not sent is said in a toast.
                if (gone || report.left) {
                    val text = listOfNotNull(
                        report.waiting.takeIf { it > 0 }
                            ?.let { app.resources.getQuantityString(R.plurals.share_waiting, it, it) },
                        report.notSent.takeIf { it > 0 }
                            ?.let { app.resources.getQuantityString(R.plurals.share_plots_not_sent, it, it) },
                    ).joinToString("\n")
                    if (text.isNotEmpty()) Toast.makeText(app, text, Toast.LENGTH_LONG).show()
                }
                if (gone) return@post
                show(SheetState.PlotsDone(found.title, report))
                if (report.saved + report.updated > 0) vibrate()
            }
        }
    }

    private fun tryNow() {
        val current = pairing ?: return
        val (card, body) = captured ?: return
        val load = session.load
        sheet.tryNow.isEnabled = false
        val outbox = Outbox.at(PairingStore.outboxFile(this))
        io.execute {
            val outcome = outbox.retryNow(body, current, ServerSink(current.server, { current.token }))
            val waiting = outbox.pending().size
            // Only what happened to the other listings; the sheet itself says what happened to this one.
            val others = outcome.others.copy(waiting = 0).summary(this)
            main.post {
                if (isDestroyed || load != session.load) return@post
                if (others != null) Toast.makeText(this, others, Toast.LENGTH_LONG).show()
                finishSave(outcome.result, card, waiting, current, load)
            }
        }
    }

    private fun finishSave(result: SaveResult, card: ListingCard, waiting: Int, current: Pairing, load: Int) {
        if (result is SaveResult.Rejected) session.onSaveRejected()
        val next = SheetState.forResult(result, card, waiting)
        show(next)
        if (next is SheetState.Saved) {
            vibrate()
            loadLimit(next, current, load)
        }
    }

    /** `CONFIRM` needs Android 11; Android 10 stays silent. */
    private fun vibrate() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            sheet.back.performHapticFeedback(HapticFeedbackConstants.CONFIRM)
        }
    }

    private fun loadPhoto(card: ListingCard, load: Int) {
        val url = card.photoUrl ?: return
        val size = resources.getDimensionPixelSize(R.dimen.thumbnail)
        extras.execute {
            val bitmap = fetchThumbnail(url, size) ?: return@execute
            main.post {
                if (isDestroyed || load != session.load) return@post
                photo = bitmap
                sheet.setThumbnail(bitmap)
            }
        }
    }

    /** The answer to a save does not carry the budget, so it is read afterwards and fills the third column. */
    private fun loadLimit(saved: SheetState.Saved, current: Pairing, load: Int) {
        val monthly = saved.figures?.budgetMonthlyEur ?: return
        extras.execute {
            val delta = SheetState.limitDelta(fetchBudget(current), monthly) ?: return@execute
            main.post {
                if (isDestroyed || load != session.load || state != saved) return@post
                show(saved.copy(limitDeltaEur = delta))
            }
        }
    }

    private fun openListing() {
        val id = (state as? SheetState.Saved)?.figures?.id ?: return
        startActivity(
            Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                .putExtra(DeskLink.EXTRA_LISTING_ID, id),
        )
        finish()
    }

    private fun flushOutbox(pairing: Pairing) {
        if (!pairing.isSignedIn) return
        val outbox = Outbox.at(PairingStore.outboxFile(this))
        io.execute {
            val message = outbox.flush(pairing, ServerSink(pairing.server, { pairing.token }))
                .summary(this) ?: return@execute
            main.post { if (!isDestroyed) Toast.makeText(this, message, Toast.LENGTH_LONG).show() }
        }
    }

    private fun show(next: SheetState) {
        state = next
        sheet.render(next)
        photo?.let(sheet::setThumbnail)
    }
}
