package dev.duomogrid.app

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class RefusalTest {
    private fun refusal(reason: String) =
        (Extracted.fromResult(JSONObject().put("ok", false).put("reason", reason)) as Extracted.NotReady).reason

    @Test
    fun `every translated refusal is still a sentence of extract js`() {
        // The script writes some sentences on one line and returns them from there; unit tests run in android/app.
        val source = File("../../extension/extract.js").readText()
        // Said by the app's own wrapper around the script, not by the script.
        for (reason in Extracted.REASONS.keys - "This page cannot be read.") {
            assertTrue(reason, source.contains("\"$reason\""))
        }
    }

    @Test
    fun `a known refusal is named by its resource and another one is kept`() {
        assertEquals(
            UiText(R.string.page_results_portal),
            refusal("Open a single listing on ImmoScout24 or Immowelt, not a results page."),
        )
        assertEquals(UiText(R.string.page_other_reason, listOf("Something new.")), refusal("Something new."))
        assertEquals(Extracted.UNREADABLE, refusal(""))
    }
}
