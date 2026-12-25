package dev.duomogrid.app

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ExtractedTest {
    private fun listing(vararg pairs: Pair<String, Any?>): JSONObject {
        val json = JSONObject()
            .put("source", "immobilienscout24")
            .put("externalId", "1")
            .put("title", "Altstadt apartment")
        for (key in Extracted.DATA_FIELDS) json.put(key, JSONObject.NULL)
        for ((key, value) in pairs) json.put(key, value ?: JSONObject.NULL)
        return json
    }

    private fun ok(listing: JSONObject) = JSONObject().put("ok", true).put("listing", listing)

    @Test
    fun `an ok result with price, rent, area, plot and rooms all null is never ready`() {
        val result = Extracted.fromResult(ok(listing()))
        assertEquals(Extracted.NotReady(Extracted.NOT_LOADED), result)
        assertFalse(Extracted.hasListingData(listing()))
        assertFalse(Extracted.hasListingData(JSONObject()))
        assertFalse(Extracted.hasListingData(null))
    }

    @Test
    fun `any one of the data fields makes it ready`() {
        for (key in Extracted.DATA_FIELDS) {
            val result = Extracted.fromResult(ok(listing(key to 42)))
            assertTrue("$key alone", result is Extracted.Ready)
        }
    }

    @Test
    fun `a refusal keeps its reason`() {
        val refusal = JSONObject().put("ok", false).put("reason", "Open a single listing on ImmoScout24 or Immowelt.")
        assertEquals(
            Extracted.NotReady(UiText(R.string.page_other_reason, listOf("Open a single listing on ImmoScout24 or Immowelt."))),
            Extracted.fromResult(refusal),
        )
    }

    @Test
    fun `parses what evaluateJavascript returns, a JSON string literal`() {
        val inner = ok(listing("priceEur" to 465000, "listingKind" to "sale")).toString()
        val raw = JSONObject.quote(inner)
        val result = Extracted.fromEvaluation(raw)
        assertTrue(result is Extracted.Ready)
        result as Extracted.Ready
        assertEquals(465000.0, result.priceEur!!, 0.0)
        assertEquals("Altstadt apartment", result.title)
        assertTrue(Extracted.fromEvaluation("null") is Extracted.NotReady)
        assertTrue(Extracted.fromEvaluation(null) is Extracted.NotReady)
        assertTrue(Extracted.fromEvaluation("\"not json\"") is Extracted.NotReady)
    }

    @Test
    fun `a rental shows its cold rent`() {
        val ready = Extracted.fromResult(ok(listing("coldRentEur" to 900, "listingKind" to "rent"))) as Extracted.Ready
        assertTrue(ready.isRent)
        assertEquals(900.0, ready.priceEur!!, 0.0)
    }
}
