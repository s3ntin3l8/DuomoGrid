package dev.duomogrid.app

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** English words the app matches on, checked against the files that write them. Unit tests run in android/app. */
class ExtractorWordsTest {
    @Test
    fun `the title extract js gives a titleless expose reads as no title`() {
        assertTrue(File("../../extension/extract.js").readText().contains("|| \"Listing\";"))
        val listing = JSONObject().put("title", "Listing").put("priceEur", 1)
        val ready = Extracted.fromResult(JSONObject().put("ok", true).put("listing", listing)) as Extracted.Ready
        assertEquals("", ready.title)
        assertEquals("Listing", ready.listing.getString("title"))
        assertEquals("", Outbox.Entry(listing.toString(), 0).title)
        assertEquals("Listing by the lake", Extracted.shownTitle("Listing by the lake"))
    }

    @Test
    fun `the translated verdicts are the ones analyze ts gives`() {
        val line = File("../../src/domain/analyze.ts").readLines().single { it.trim().startsWith("const verdict =") }
        // "rent" and "not scored" are the unscored cases, which the sheet does not show as a verdict.
        val words = Regex("\"([^\"]+)\"").findAll(line).map { it.groupValues[1] }.toSet() - setOf("rent", "not scored")
        assertEquals(words, ShareSheet.VERDICTS.keys)
    }
}
