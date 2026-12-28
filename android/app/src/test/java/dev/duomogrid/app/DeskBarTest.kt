package dev.duomogrid.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DeskBarTest {
    private val start = DeskBar(hasListener = true).started(paired = true, now = 0)

    @Test
    fun `a normal start never shows the bar`() {
        assertFalse(start.visible(0))
        val loaded = start.shown(true).finished(true, 1_000)
        assertFalse(loaded.visible(1_000))
        assertFalse(loaded.said(DeskMessage.READY).visible(60_000))
        // The desk may be ready before the page has finished.
        assertFalse(start.said(DeskMessage.READY).finished(true, 1_000).visible(60_000))
    }

    @Test
    fun `a sign-in card of the desk shows it until the desk is there`() {
        val gate = start.finished(true, 100).said(DeskMessage.GATE)
        assertTrue(gate.visible(100))
        assertFalse(gate.said(DeskMessage.READY).visible(200))
    }

    @Test
    fun `asking for another connection changes nothing`() {
        val ready = start.said(DeskMessage.READY)
        assertEquals(ready, ready.said(DeskMessage.CHANGE_CONNECTION))
    }

    @Test
    fun `a page of another origin shows it, also after a redirect`() {
        assertTrue(start.started(false, 10).visible(10))
        assertTrue(start.shown(false).visible(10))
        assertTrue(start.finished(false, 10).visible(10))
        // Signed in: back on the desk, which gets its time again.
        assertFalse(start.started(false, 10).started(true, 20).visible(20))
    }

    @Test
    fun `a notice or a WebView without a listener shows it`() {
        assertTrue(start.copy(notice = true).said(DeskMessage.READY).visible(0))
        assertTrue(DeskBar(hasListener = false).started(true, 0).visible(0))
        assertNull(DeskBar(hasListener = false).started(true, 0).dueIn(0))
    }

    @Test
    fun `a loaded page that stays silent shows it after five seconds`() {
        // A jump within the page reports it finished again.
        val older = start.finished(true, 1_000).finished(true, 4_000)
        assertFalse(older.visible(5_999))
        assertEquals(1L, older.dueIn(5_999))
        assertTrue(older.visible(6_000))
        assertNull(older.dueIn(6_000))
    }

    @Test
    fun `a new page forgets what the last one said`() {
        val next = start.said(DeskMessage.READY).started(true, 100).finished(true, 200)
        assertTrue(next.visible(5_200))
    }

    @Test
    fun `a page that never finishes loading shows it in the end`() {
        assertEquals(DeskBar.LOADING_MS, start.dueIn(0))
        assertFalse(start.visible(DeskBar.LOADING_MS - 1))
        assertTrue(start.visible(DeskBar.LOADING_MS))
    }
}
