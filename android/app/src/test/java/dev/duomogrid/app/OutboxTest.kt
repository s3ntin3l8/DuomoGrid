package dev.duomogrid.app

import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files

class OutboxTest {
    private val dir: File = Files.createTempDirectory("outbox").toFile()
    private val file = File(dir, "outbox.json")
    private val outbox = Outbox(file)
    private val token = "s3cret-token-value"

    @After
    fun cleanUp() {
        dir.deleteRecursively()
    }

    private fun body(id: String, title: String = "Listing $id") =
        JSONObject().put("source", "immobilienscout24").put("externalId", id).put("title", title).put("priceEur", 1).toString()

    /** A sink that answers from a script and records what it was sent. */
    private class Scripted(vararg answers: SaveResult) : ListingSink {
        private val queue = ArrayDeque(answers.toList())
        val sent = mutableListOf<String>()
        override fun save(body: String): SaveResult {
            sent += body
            return queue.removeFirstOrNull() ?: SaveResult.Saved(created = true)
        }
    }

    @Test
    fun `a network failure queues the listing`() {
        val result = outbox.submit(body("1"), Scripted(SaveResult.Retry(said("The server cannot be reached."))))
        assertTrue(result is SaveResult.Retry)
        assertEquals(listOf(body("1")), outbox.pending().map { it.body })
    }

    @Test
    fun `a 2xx is not queued, and a flush that gets a 2xx drops the entry`() {
        outbox.submit(body("1"), Scripted(SaveResult.Saved(created = true)))
        assertTrue(outbox.pending().isEmpty())

        outbox.enqueue(body("2"))
        val report = outbox.flush(Scripted(SaveResult.Saved(created = false)))
        assertEquals(1, report.sent)
        assertTrue(outbox.pending().isEmpty())
        assertFalse(file.exists())
    }

    @Test
    fun `a 5xx keeps the entry`() {
        outbox.enqueue(body("1"))
        val report = outbox.flush(Scripted(ServerSink.classify(503, "")))
        assertEquals(0, report.sent)
        assertEquals(1, report.waiting)
        assertEquals(listOf(body("1")), outbox.pending().map { it.body })
    }

    @Test
    fun `401 and 400 are never queued and never retried`() {
        for (status in listOf(401, 400)) {
            val result = outbox.submit(body("$status"), Scripted(ServerSink.classify(status, "")))
            assertTrue(result is SaveResult.Rejected)
            assertTrue(outbox.pending().isEmpty())
        }
        outbox.enqueue(body("1", "Altstadt"))
        val sink = Scripted(ServerSink.classify(401, ""))
        val report = outbox.flush(sink)
        assertEquals(1, sink.sent.size)
        assertEquals("Altstadt", report.rejected.single().first)
        assertEquals(401, report.rejected.single().second.status)
        assertTrue(outbox.pending().isEmpty())
        outbox.flush(sink)
        assertEquals(1, sink.sent.size)
    }

    @Test
    fun `the first retryable failure stops the run and keeps the rest`() {
        outbox.enqueue(body("1"), now = 1)
        outbox.enqueue(body("2"), now = 2)
        outbox.enqueue(body("3"), now = 3)
        val sink = Scripted(SaveResult.Saved(created = true), SaveResult.Retry(said("offline")))
        val report = outbox.flush(sink)
        assertEquals(2, sink.sent.size)
        assertEquals(1, report.sent)
        assertEquals(listOf(body("2"), body("3")), outbox.pending().map { it.body })
    }

    @Test
    fun `a successful save drops an older queued capture of the same exposé`() {
        outbox.enqueue(body("1", "old"))
        outbox.enqueue(body("2"))
        outbox.submit(body("1", "new"), Scripted(SaveResult.Saved(created = false)))
        assertEquals(listOf(body("2")), outbox.pending().map { it.body })
    }

    @Test
    fun `listings without an external id never replace each other`() {
        val a = JSONObject().put("source", "immowelt").put("externalId", JSONObject.NULL).put("title", "a").toString()
        val b = JSONObject().put("source", "immowelt").put("externalId", JSONObject.NULL).put("title", "b").toString()
        outbox.enqueue(a)
        outbox.enqueue(b)
        assertEquals(listOf("a", "b"), outbox.pending().map { it.title })
    }

    @Test
    fun `a newer capture of the same exposé replaces the queued one`() {
        outbox.enqueue(body("1", "old"))
        outbox.enqueue(body("1", "new"))
        assertEquals(listOf("new"), outbox.pending().map { it.title })
    }

    @Test
    fun `the outbox file never holds the token`() {
        val sink = ServerSink("http://127.0.0.1:9", { token })
        outbox.submit(body("1"), sink)
        assertTrue(file.exists())
        assertFalse(file.readText().contains(token))
        assertFalse(file.readText().contains("Bearer"))
    }

    @Test
    fun `an outbox flush with an empty token sends nothing`() {
        outbox.enqueue(body("1"))
        val sink = Scripted(SaveResult.Saved(created = true))
        val report = outbox.flush(Pairing("https://duomogrid.example.org", ""), sink)
        assertEquals(0, report.sent)
        assertEquals(1, report.waiting)
        assertTrue(sink.sent.isEmpty())
        assertEquals(listOf(body("1")), outbox.pending().map { it.body })
    }

    @Test
    fun `tells its watcher of every change and counts what waits`() {
        val counts = mutableListOf<Int>()
        val stop = outbox.watch { counts += outbox.count() }
        outbox.enqueue(body("1"))
        outbox.enqueue(body("2"))
        outbox.flush(Scripted(SaveResult.Saved(true), SaveResult.Saved(true)))
        stop()
        outbox.enqueue(body("3"))
        assertEquals(listOf(1, 2, 0), counts)
    }
}
