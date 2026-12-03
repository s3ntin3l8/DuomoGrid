package dev.duomogrid.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The share texts recorded in the Android spike (#75), on an emulator and a Pixel 10 Pro Fold. */
class ShareTextTest {
    @Test
    fun `takes the exposé URL out of the ImmoScout24 app's prose`() {
        val text = "I found this offer on ImmoScout24:\n" +
            "https://www.immobilienscout24.de/expose/158123456?utm_source=app&utm_medium=share&utm_campaign=expose\n\n" +
            "Details: 3 rooms, 80 m², € 300,000"
        assertEquals(
            "https://www.immobilienscout24.de/expose/158123456?utm_source=app&utm_medium=share&utm_campaign=expose",
            ShareText.firstUrl(text),
        )
    }

    @Test
    fun `takes the Immowelt app's bare URL with its utm parameters`() {
        val text = "https://www.immowelt.de/expose/2abcd3f?utm_source=share&utm_medium=app&utm_campaign=android"
        assertEquals(text, ShareText.firstUrl(text))
    }

    @Test
    fun `takes Chrome's bare URL`() {
        assertEquals(
            "https://www.immobilienscout24.de/expose/158123456",
            ShareText.firstUrl("https://www.immobilienscout24.de/expose/158123456"),
        )
    }

    @Test
    fun `takes the first URL and drops sentence punctuation after it`() {
        assertEquals(
            "https://www.immowelt.de/expose/1",
            ShareText.firstUrl("See https://www.immowelt.de/expose/1. Also http://example.org/2"),
        )
    }

    @Test
    fun `returns null without a URL`() {
        assertNull(ShareText.firstUrl(null))
        assertNull(ShareText.firstUrl(""))
        assertNull(ShareText.firstUrl("Gleich geht's weiter"))
        assertNull(ShareText.firstUrl("ftp://example.org/file"))
    }
}
