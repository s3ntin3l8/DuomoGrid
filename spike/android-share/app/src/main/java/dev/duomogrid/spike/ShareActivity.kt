package dev.duomogrid.spike

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Typeface
import android.os.Bundle
import android.os.Debug
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Throwaway spike for #75. Receives ACTION_SEND text/plain, loads the shared URL in a VISIBLE
 * WebView, runs the repo's unchanged extension/extract.js on the loaded page, and POSTs
 * `result.listing` to /listings, exactly as extension/popup.js does. No headless load, no server fetch.
 */
class ShareActivity : Activity() {
    private val tag = "DUOMO"
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()

    private lateinit var status: TextView
    private lateinit var statusScroll: ScrollView
    private lateinit var urlField: EditText
    private lateinit var web: WebView

    private val extractSource by lazy { assets.open("extract.js").bufferedReader().use { it.readText() } }

    private var loadStartedAt = 0L
    private var attempts = 0
    private var saved = false
    private var lastGood: JSONObject? = null
    private val poll = Runnable { evaluate(auto = true) }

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
        main.removeCallbacks(poll)
        web.destroy()
        io.shutdown()
        super.onDestroy()
    }

    private fun buildUi() {
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; fitsSystemWindows = true }
        val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        urlField = EditText(this).apply { hint = "Exposé URL"; textSize = 12f; isSingleLine = true }
        row.addView(urlField, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        row.addView(button("Open") { open(urlField.text.toString().trim()) })
        row.addView(button("Capture") { evaluate(auto = false) })
        row.addView(button("Save again") { lastGood?.let { post(it) } ?: line("Nothing captured yet.") })
        root.addView(row, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))

        status = TextView(this).apply { typeface = Typeface.MONOSPACE; textSize = 10f; setPadding(16, 8, 16, 8) }
        statusScroll = ScrollView(this).apply { addView(status) }
        root.addView(statusScroll, LinearLayout.LayoutParams(MATCH_PARENT, 0, 2f))

        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val scheme = request.url.scheme ?: ""
                    if (scheme != "http" && scheme != "https") {
                        line("blocked non-web navigation: ${request.url}")
                        return true
                    }
                    return false
                }

                override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                    line("page started +${since()} ms: $url")
                }

                override fun onPageFinished(view: WebView, url: String) {
                    line("page finished +${since()} ms: $url")
                    main.removeCallbacks(poll)
                    if (!saved) main.post(poll)
                }
            }
        }
        root.addView(web, LinearLayout.LayoutParams(MATCH_PARENT, 0, 3f))
        setContentView(root)
    }

    private fun button(label: String, action: () -> Unit) =
        Button(this).apply { text = label; textSize = 11f; isAllCaps = false; setOnClickListener { action() } }

    /** Item 1/2: log the whole incoming intent, then load the first URL in it. */
    private fun handle(intent: Intent) {
        line("— intent —")
        line("webview UA=${web.settings.userAgentString}")
        line("action=${intent.action} type=${intent.type} categories=${intent.categories}")
        line("referrer=${referrer}")
        intent.extras?.let { extras ->
            for (key in extras.keySet()) {
                @Suppress("DEPRECATION") val value = extras.get(key)
                line("extra $key = ${value?.let { "${it.javaClass.simpleName}: $it" }}")
            }
        }
        intent.clipData?.let { clip ->
            line("clipData description=${clip.description}")
            for (i in 0 until clip.itemCount) {
                val item = clip.getItemAt(i)
                line("clipData[$i] text=${item.text} uri=${item.uri} html=${item.htmlText} intent=${item.intent}")
            }
        } ?: line("clipData=null")
        if (intent.action != Intent.ACTION_SEND) return
        val text = intent.getStringExtra(Intent.EXTRA_TEXT)
            ?: intent.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.text?.toString()
            ?: ""
        val url = Regex("""https?://\S+""").find(text)?.value
        if (url == null) {
            line("No URL in the shared text.")
            return
        }
        urlField.setText(url)
        open(url)
    }

    private fun open(url: String) {
        if (url.isEmpty()) return
        saved = false
        lastGood = null
        attempts = 0
        main.removeCallbacks(poll)
        loadStartedAt = SystemClock.elapsedRealtime()
        line("— load $url —")
        web.loadUrl(url)
    }

    private fun since() = SystemClock.elapsedRealtime() - loadStartedAt

    /**
     * Run extract.js, then duomoExtract(document, location.href). On auto runs, retry once a second
     * for up to 20 s until the result carries real data. A result with ok: true but no price, rent,
     * area, plot or rooms is the IS24 bot-check page (#74): it is never posted.
     */
    private fun evaluate(auto: Boolean) {
        attempts++
        val script = "try {\n$extractSource\n;JSON.stringify(duomoExtract(document, location.href))\n}" +
            " catch (e) { JSON.stringify({ ok: false, reason: 'script error: ' + e }) }"
        val t0 = SystemClock.elapsedRealtime()
        web.evaluateJavascript(script) { raw ->
            val ms = SystemClock.elapsedRealtime() - t0
            val json = try {
                JSONObject(JSONArray("[$raw]").getString(0))
            } catch (e: Exception) {
                JSONObject().put("ok", false).put("reason", "result is not JSON: $raw")
            }
            val ok = json.optBoolean("ok")
            val listing = json.optJSONObject("listing")
            val hasData = listing != null && listOf("priceEur", "coldRentEur", "livingAreaM2", "plotAreaM2", "rooms")
                .any { !listing.isNull(it) }
            line("extract #$attempts +${since()} ms (script $ms ms): ok=$ok hasData=$hasData" +
                (if (!ok) " reason=${json.optString("reason")}" else " title=${listing?.optString("title")}"))
            when {
                ok && hasData -> {
                    lastGood = listing
                    line(summary(listing!!))
                    line(memory())
                    if (!saved) post(listing)
                }
                auto && attempts < 20 -> main.postDelayed(poll, 1000)
                auto -> line("Still no listing data after 20 s. Deal with any wall in the page, then tap Capture.")
                ok -> line("Refused: the page has no price, rent, area, plot or rooms yet (bot check?). Not saved.")
                else -> line("Refused: ${json.optString("reason")}")
            }
        }
    }

    private fun summary(l: JSONObject): String {
        val keys = listOf("source", "externalId", "listingKind", "title", "priceEur", "coldRentEur", "warmRentEur",
            "livingAreaM2", "plotAreaM2", "rooms", "postalCode", "city", "street", "latitude", "yearBuilt",
            "energyClass", "hausgeldEur")
        val parts = keys.map { k -> "$k=${if (l.isNull(k)) "null" else l.get(k).toString().take(50)}" }
        return parts.joinToString("\n") +
            "\nimages=${l.optJSONArray("images")?.length() ?: 0} details=${l.optJSONArray("details")?.length() ?: 0}" +
            " keys=${l.length()}"
    }

    private fun memory(): String {
        val mi = Debug.MemoryInfo().also { Debug.getMemoryInfo(it) }
        return "app process PSS=${mi.totalPss / 1024} MB (WebView renderer is a separate process)"
    }

    /** Item 4: POST /listings with the bearer token. The body is `result.listing`, as popup.js sends. */
    private fun post(listing: JSONObject) {
        saved = true
        val body = listing.toString()
        line("POST ${BuildConfig.DUOMO_SERVER}/listings …")
        io.execute {
            val t0 = SystemClock.elapsedRealtime()
            val result = try {
                val conn = URL("${BuildConfig.DUOMO_SERVER}/listings").openConnection() as HttpURLConnection
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.connectTimeout = 10000
                conn.readTimeout = 15000
                conn.setRequestProperty("content-type", "application/json")
                conn.setRequestProperty("authorization", "Bearer ${BuildConfig.DUOMO_TOKEN}")
                conn.outputStream.use { it.write(body.toByteArray()) }
                val code = conn.responseCode
                val text = (if (code < 400) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
                val ms = SystemClock.elapsedRealtime() - t0
                if (code in 200..299) {
                    val json = JSONObject(text)
                    val created = json.opt("created")
                    val id = json.opt("id") ?: json.optJSONObject("listing")?.opt("id")
                    val price = if (listing.optString("listingKind") == "rent") listing.opt("coldRentEur") else listing.opt("priceEur")
                    "${if (created == true) "Saved" else "Updated"} — HTTP $code created=$created id=$id ($ms ms)\n" +
                        "${listing.optString("title")}\nprice: $price €"
                } else {
                    "Refused — HTTP $code ($ms ms): ${text.take(300)}"
                }
            } catch (e: Exception) {
                saved = false
                "POST failed: $e"
            }
            main.post { line(result) }
        }
    }

    private fun line(s: String) {
        Log.i(tag, s)
        if (!::status.isInitialized) return
        status.append(s + "\n")
        statusScroll.post { statusScroll.fullScroll(ScrollView.FOCUS_DOWN) }
    }
}
