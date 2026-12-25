package dev.duomogrid.app

import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/**
 * Loads a saved exposé from `test/extension/fixtures/` into a real WebView, runs the bundled `extract.js` exactly as
 * the share screen does ([Extracted.script]), and checks the same `duomoExtract` result the Vitest suite asserts
 * (`test/extension/extract-page.test.ts`, `test/extension/extract.test.ts`).
 */
@RunWith(AndroidJUnit4::class)
class ExtractFixtureTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()

    private fun extract(fixture: String, href: String): JSONObject {
        val html = instrumentation.context.assets.open(fixture).bufferedReader().use { it.readText() }
        val source = instrumentation.targetContext.assets.open("extract.js").bufferedReader().use { it.readText() }
        val loaded = CountDownLatch(1)
        val webRef = AtomicReference<WebView>()
        instrumentation.runOnMainSync {
            val web = WebView(instrumentation.targetContext)
            web.settings.javaScriptEnabled = true
            web.settings.domStorageEnabled = true
            web.webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String) {
                    loaded.countDown()
                }
            }
            webRef.set(web)
            web.loadDataWithBaseURL(href, html, "text/html", "utf-8", null)
        }
        assertTrue("page loaded", loaded.await(30, TimeUnit.SECONDS))
        val raw = AtomicReference<String>()
        val evaluated = CountDownLatch(1)
        instrumentation.runOnMainSync {
            webRef.get().evaluateJavascript(Extracted.script(source)) {
                raw.set(it)
                evaluated.countDown()
            }
        }
        assertTrue("script evaluated", evaluated.await(30, TimeUnit.SECONDS))
        instrumentation.runOnMainSync { webRef.get().destroy() }
        return JSONObject(org.json.JSONArray("[${raw.get()}]").getString(0))
    }

    private fun assertFields(listing: JSONObject, expected: Map<String, Any?>) {
        for ((key, value) in expected) {
            val actual = if (listing.isNull(key)) null else listing.get(key)
            when (value) {
                is Double -> assertEquals(key, value, (actual as Number).toDouble(), 1e-9)
                is Int -> assertEquals(key, value, (actual as Number).toInt())
                else -> assertEquals(key, value, actual)
            }
        }
    }

    @Test
    fun readsTheSyntheticImmoScout24Expose() {
        val result = extract("synthetic-expose.html", "https://www.immobilienscout24.de/expose/999001")
        assertTrue(result.toString(), result.getBoolean("ok"))
        assertFields(
            result.getJSONObject("listing"),
            mapOf(
                "source" to "immobilienscout24",
                "externalId" to "999001",
                "title" to "Altstadt apartment",
                "priceEur" to 465000,
                "livingAreaM2" to 92.5,
                "plotAreaM2" to 520,
                "city" to "Landshut",
                "postalCode" to "84028",
                "state" to "Bayern",
                "latitude" to 48.537,
                "longitude" to 12.152,
                "propertyType" to "apartment",
                "listingKind" to "sale",
            ),
        )
        assertTrue(Extracted.fromResult(result) is Extracted.Ready)
    }

    @Test
    fun readsTheSyntheticImmoweltExpose() {
        val result = extract("synthetic-immowelt.html", "https://www.immowelt.de/expose/iw-77")
        assertTrue(result.toString(), result.getBoolean("ok"))
        assertFields(
            result.getJSONObject("listing"),
            mapOf(
                "source" to "immowelt",
                "externalId" to "iw-77",
                "title" to "Isar house",
                "priceEur" to 210000,
                "livingAreaM2" to 118,
                "plotAreaM2" to 640,
                "city" to "Landshut",
                "postalCode" to "84028",
                "state" to "Bayern",
                "latitude" to 48.537,
                "longitude" to 12.151,
                "propertyType" to "house",
                "listingKind" to "sale",
            ),
        )
    }

    @Test
    fun refusesTheImmoScout24BotCheck() {
        val result = extract("synthetic-is24-interstitial.html", "https://www.immobilienscout24.de/expose/123")
        assertEquals(false, result.getBoolean("ok"))
        assertEquals("The exposé has not loaded yet. Wait for the page, then try again.", result.getString("reason"))
        assertTrue(Extracted.fromResult(result) is Extracted.NotReady)
    }

    @Test
    fun readsTheAvailablePlotsOfTheSyntheticBaupilotArea() {
        val result = extract("synthetic-baupilot-area.html", "https://www.baupilot.com/beispieldorf/am-musterhang")
        assertTrue(result.toString(), result.getBoolean("ok"))
        val area = Extracted.fromResult(result) as Extracted.Area
        assertEquals(
            listOf("GR99001", "GR99004", "GR99005"),
            area.listings.map { it.getString("externalId") },
        )
        assertEquals(2, area.skipped)
    }
}
