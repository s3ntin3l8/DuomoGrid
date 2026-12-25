package dev.duomogrid.app

import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.IOException
import java.nio.file.Files

/** Saving all available plots of a development area. */
class AreaSaveTest {
    private val dir: File = Files.createTempDirectory("area").toFile()
    private val file = File(dir, "outbox.json")
    private val outbox = Outbox(file)

    @After
    fun cleanUp() {
        dir.deleteRecursively()
    }

    private fun plot(id: String, title: String = "Plot $id") =
        JSONObject().put("source", "baupilot").put("externalId", id).put("title", title).put("plotAreaM2", 500)

    private val bodies = listOf("GR1", "GR2", "GR3", "GR4").map { plot(it).toString() }

    private val created = SaveResult.Saved(created = true)
    private val refused422 = ServerSink.classify(422, "")
    private val unauthorized = ServerSink.classify(401, "")

    /** What [ServerSink] answers when the connection fails. */
    private val offline = ServerSink("https://example.org", { "t" }, { throw IOException("offline") }).save("{}")

    private class Scripted(vararg answers: SaveResult) : ListingSink {
        private val queue = ArrayDeque(answers.toList())
        val sent = mutableListOf<String>()

        override fun save(body: String): SaveResult {
            sent += body
            return queue.removeFirst()
        }
    }

    private fun queuedIds() = outbox.pending().map { JSONObject(it.body).getString("externalId") }

    @Test
    fun `the area result carries its name, its plots unchanged and the skipped count`() {
        val result = JSONObject()
            .put("ok", true)
            .put("title", "Am Musterhang")
            .put("listings", JSONArray().put(plot("GR1")).put(plot("GR2")))
            .put("skipped", 3)
        val raw = JSONObject.quote(result.toString())
        val area = Extracted.fromEvaluation(raw) as Extracted.Area
        assertEquals("Am Musterhang", area.title)
        assertEquals(listOf("GR1", "GR2"), area.listings.map { it.getString("externalId") })
        assertEquals(500, area.listings[0].getInt("plotAreaM2"))
        assertEquals(3, area.skipped)
    }

    @Test
    fun `a refused area page is not ready`() {
        val result = JSONObject().put("ok", false).put("reason", "No plots found on this page.")
        assertEquals(Extracted.NotReady("No plots found on this page."), Extracted.fromResult(result))
    }

    @Test
    fun `only a two segment baupilot address is an area page`() {
        val area = Regex(Extracted.AREA_PAGE)
        for (url in listOf(
            "https://www.baupilot.com/beispieldorf/am-musterhang",
            "https://baupilot.com/beispieldorf/am-musterhang/",
            "https://www.baupilot.com/beispieldorf/am-musterhang?x=1#map",
        )) {
            assertTrue(url, area.containsMatchIn(url))
        }
        for (url in listOf(
            "https://www.baupilot.com/beispieldorf",
            "https://www.baupilot.com/beispieldorf/am-musterhang/bauplatz-7",
            "http://www.baupilot.com/beispieldorf/am-musterhang",
            "https://www.baupilot.com.example.org/beispieldorf/am-musterhang",
            "https://www.immowelt.de/expose/iw-77",
        )) {
            assertFalse(url, area.containsMatchIn(url))
        }
    }

    @Test
    fun `an area is offered once, and nothing more is read or saved until the next share`() {
        val session = CaptureSession(clock = { 0L }).apply { reset() }
        val area = Extracted.Area("Am Musterhang", listOf(plot("GR1")), skipped = 2)
        session.onPageStarted()
        session.onPageFinished()
        session.beginEvaluation()
        val next = session.onResult(session.load, area, manual = false)
        assertEquals(CaptureSession.Next.Offer(area), next)
        assertEquals(SheetState.Area("Am Musterhang", 1, 2), SheetState.forNext(next))
        assertFalse(session.isLooping)
        assertFalse(session.beginEvaluation())
        session.onPageStarted()
        assertFalse(session.onPageFinished())
    }

    @Test
    fun `a mixed run counts each outcome and queues only the network failure`() {
        val sink = Scripted(created, refused422, offline, SaveResult.Saved(created = false))
        val numbers = mutableListOf<Int>()
        val report = outbox.submitAll(bodies, sink, progress = numbers::add)
        assertEquals(Outbox.RunReport(saved = 1, updated = 1, waiting = 1, refused = 1), report)
        assertEquals(bodies, sink.sent)
        assertEquals(listOf(1, 2, 3, 4), numbers)
        assertEquals(listOf(bodies[2]), outbox.pending().map { it.body })
    }

    @Test
    fun `every network failure gets its own entry`() {
        val report = outbox.submitAll(bodies, Scripted(offline, offline, offline, offline))
        assertEquals(4, report.waiting)
        assertEquals(listOf("GR1", "GR2", "GR3", "GR4"), queuedIds())
    }

    @Test
    fun `every plot is queued before the first request`() {
        var atFirstRequest = emptyList<String>()
        val sink = object : ListingSink {
            override fun save(body: String): SaveResult {
                if (atFirstRequest.isEmpty()) atFirstRequest = Outbox(file).pending().map { it.body }
                return created
            }
        }
        outbox.submitAll(bodies, sink)
        assertEquals(bodies, atFirstRequest)
        assertFalse(file.exists())
    }

    @Test
    fun `leaving the screen sends nothing more and keeps the rest`() {
        val sink = Scripted(created, created, created, created)
        val report = outbox.submitAll(bodies, sink, leaving = { sink.sent.isNotEmpty() })
        assertEquals(Outbox.RunReport(saved = 1, waiting = 3, left = true), report)
        assertEquals(1, sink.sent.size)
        assertEquals(listOf("GR2", "GR3", "GR4"), queuedIds())
    }

    @Test
    fun `a 401 stops the run and queues none of the unsent plots`() {
        val sink = Scripted(created, unauthorized)
        val report = outbox.submitAll(bodies, sink)
        assertEquals(Outbox.RunReport(saved = 1, notSent = 3), report)
        assertEquals(2, sink.sent.size)
        assertFalse(file.exists())
    }

    @Test
    fun `a 401 answered after the screen was left keeps the plots never sent`() {
        val sink = Scripted(created, unauthorized)
        val report = outbox.submitAll(bodies, sink, leaving = { sink.sent.size == 2 })
        assertEquals(Outbox.RunReport(saved = 1, waiting = 2, notSent = 1, left = true), report)
        assertEquals(2, sink.sent.size)
        assertEquals(listOf("GR3", "GR4"), queuedIds())
    }

    @Test
    fun `a run keeps other queued listings, and a rejection keeps an older capture of the plot`() {
        val other = plot("GR9").toString()
        val older = plot("GR2", "older capture").toString()
        outbox.enqueue(other)
        outbox.enqueue(older)
        outbox.submitAll(bodies.take(2), Scripted(created, unauthorized))
        assertEquals(listOf(other, older), outbox.pending().map { it.body })
        outbox.submitAll(bodies.take(2), Scripted(created, refused422))
        assertEquals(listOf(other, older), outbox.pending().map { it.body })
        outbox.submitAll(bodies.take(2), Scripted(created, created))
        assertEquals(listOf(other), outbox.pending().map { it.body })
    }
}
