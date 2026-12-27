package dev.duomogrid.app

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.HttpURLConnection
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.URL

/** A listing the portal says is gone: read, reported to the server, and shown as told or as failed. */
class GoneListingTest {
    private val result = JSONObject()
        .put("ok", false)
        .put("offline", true)
        .put("reason", "The portal says this listing is no longer online.")
        .put("source", "immobilienscout24")
        .put("externalId", "100000001")
        .put("sourceUrl", "https://www.immobilienscout24.de/expose/100000001")
    private val gone = Extracted.fromResult(result) as Extracted.Gone

    private class Stub(url: URL, private val status: Int) : HttpURLConnection(url) {
        val sent = ByteArrayOutputStream()
        val headers = mutableMapOf<String, String>()
        override fun connect() = Unit
        override fun disconnect() = Unit
        override fun usingProxy() = false
        override fun setRequestProperty(key: String, value: String) { headers[key] = value }
        override fun getOutputStream() = sent
        override fun getResponseCode() = if (status == 0) throw IOException("down") else status
        override fun getInputStream() = ByteArrayInputStream(ByteArray(0))
        override fun getErrorStream() = null
    }

    private fun report(status: Int): Pair<SaveResult, Stub> {
        lateinit var stub: Stub
        val sink = ServerSink("https://duo.example/", { "tok" }, { url -> Stub(url, status).also { stub = it } })
        return sink.reportOffline(gone.identity) to stub
    }

    @Test
    fun `the refusal carries the identity and its translated reason`() {
        assertEquals(UiText(R.string.page_gone), gone.reason)
        val identity = JSONObject(gone.identity)
        assertEquals(3, identity.length())
        assertEquals("immobilienscout24", identity.getString("source"))
        assertEquals("100000001", identity.getString("externalId"))
        assertEquals("https://www.immobilienscout24.de/expose/100000001", identity.getString("sourceUrl"))
    }

    @Test
    fun `it is reported once, without waiting for more page loads`() {
        val session = CaptureSession(clock = { 0L })
        assertTrue(session.onPageFinished())
        assertTrue(session.beginEvaluation())
        val next = session.onResult(session.load, gone, false)
        assertEquals(CaptureSession.Next.Report(gone), next)
        assertEquals(SheetState.Reporting, SheetState.forNext(next))
        assertTrue(!session.beginEvaluation())
        // A failed report lets the page be read again.
        session.onSaveRejected()
        assertTrue(session.beginEvaluation())
    }

    @Test
    fun `the report goes to listings offline with the token`() {
        val (result, stub) = report(204)
        assertEquals("/listings/offline", stub.url.path)
        assertEquals("POST", stub.requestMethod)
        assertEquals("Bearer tok", stub.headers["Authorization"])
        assertEquals(gone.identity, stub.sent.toString("UTF-8"))
        assertEquals(SheetState.Reported(gone.reason), SheetState.forReport(result, gone.reason))
    }

    @Test
    fun `a failed report is shown as failed`() {
        assertEquals(
            SheetState.NotReported(gone.reason, UiText(R.string.save_unreachable)),
            SheetState.forReport(report(0).first, gone.reason),
        )
        assertTrue(SheetState.forReport(report(502).first, gone.reason) is SheetState.NotReported)
        assertTrue(SheetState.forReport(report(401).first, gone.reason) is SheetState.NotReported)
    }
}
