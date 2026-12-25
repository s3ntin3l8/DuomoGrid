package dev.duomogrid.app

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CaptureSessionTest {
    private var now = 0L
    private val session = CaptureSession(clock = { now }).apply { reset() }
    private val ready = Extracted.Ready(JSONObject().put("priceEur", 1))
    private val notLoaded = Extracted.NotReady(Extracted.NOT_LOADED)

    @Test
    fun `repeated onPageFinished for one navigation starts one loop`() {
        session.onPageStarted()
        assertTrue(session.onPageFinished())
        assertFalse(session.onPageFinished())
        assertFalse(session.onPageFinished())
    }

    @Test
    fun `a second navigation while the loop runs does not start another loop`() {
        session.onPageStarted()
        assertTrue(session.onPageFinished())
        session.onPageStarted() // the bot check reloads the page
        assertFalse(session.onPageFinished())
    }

    @Test
    fun `only one evaluation is in flight at a time`() {
        session.onPageStarted()
        session.onPageFinished()
        assertTrue(session.beginEvaluation())
        assertFalse(session.beginEvaluation())
        session.onResult(session.load, notLoaded, manual = false)
        assertTrue(session.beginEvaluation())
    }

    @Test
    fun `retries once a second for 20 s, then gives up, and a new navigation starts a new loop`() {
        session.onPageStarted()
        session.onPageFinished()
        var retries = 0
        while (true) {
            assertTrue(session.beginEvaluation())
            val next = session.onResult(session.load, notLoaded, manual = false)
            if (next is CaptureSession.Next.RetryIn) {
                assertEquals(1_000L, next.delayMillis)
                retries++
                now += next.delayMillis
                continue
            }
            assertEquals(CaptureSession.Next.GaveUp(Extracted.NOT_LOADED), next)
            break
        }
        assertEquals(20, retries)
        assertFalse(session.isLooping)
        assertFalse(session.onPageFinished()) // the same navigation does not restart it
        session.onPageStarted() // the user solved a slider
        assertTrue(session.onPageFinished())
    }

    @Test
    fun `a ready result is handed out for saving once`() {
        session.onPageStarted()
        session.onPageFinished()
        session.beginEvaluation()
        assertEquals(CaptureSession.Next.Save(ready), session.onResult(session.load, ready, manual = false))
        assertFalse(session.beginEvaluation())
        assertEquals(CaptureSession.Next.Ignore, session.onResult(session.load, ready, manual = true))
        session.onPageStarted()
        assertFalse(session.onPageFinished())
    }

    @Test
    fun `a rejected save lets Capture run again`() {
        session.beginEvaluation()
        session.onResult(session.load, ready, manual = true)
        session.onSaveRejected()
        assertTrue(session.beginEvaluation())
    }

    @Test
    fun `a manual capture without data is refused and does not schedule anything`() {
        assertTrue(session.beginEvaluation())
        assertEquals(CaptureSession.Next.Refused(said("nope")), session.onResult(session.load, Extracted.NotReady(said("nope")), manual = true))
    }

    @Test
    fun `a loop tick during a manual capture waits instead of evaluating twice`() {
        session.onPageStarted()
        session.onPageFinished()
        assertTrue(session.beginEvaluation()) // manual capture in flight
        assertFalse(session.beginEvaluation()) // the loop tick
        assertTrue(session.onTickSkipped() is CaptureSession.Next.RetryIn)
    }

    @Test
    fun `a result from an earlier share is ignored`() {
        val old = session.load
        session.beginEvaluation()
        session.reset()
        assertEquals(CaptureSession.Next.Ignore, session.onResult(old, ready, manual = false))
        assertTrue(session.beginEvaluation())
    }
}
