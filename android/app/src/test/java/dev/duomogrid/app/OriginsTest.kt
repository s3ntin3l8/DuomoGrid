package dev.duomogrid.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OriginsTest {
    @Test
    fun `compares scheme, host and port, not a prefix`() {
        assertTrue(Origins.same("https://desk.example.org/listings/1", "https://desk.example.org"))
        assertTrue(Origins.same("https://DESK.example.org:443/", "https://desk.example.org"))
        assertFalse(Origins.same("https://desk.example.org.evil.test/", "https://desk.example.org"))
        assertFalse(Origins.same("http://desk.example.org/", "https://desk.example.org"))
        assertFalse(Origins.same("https://desk.example.org:8443/", "https://desk.example.org"))
        assertFalse(Origins.same("https://www.immobilienscout24.de/expose/1", "https://desk.example.org"))
        assertFalse(Origins.same("javascript:alert(1)", "https://desk.example.org"))
    }

    @Test
    fun `pairs an https origin, or http only on this device or the emulator host`() {
        assertEquals("https://desk.example.org", Origins.pairable(" https://desk.example.org/ "))
        assertEquals("https://desk.example.org:8443", Origins.pairable("https://desk.example.org:8443"))
        assertEquals("http://10.0.2.2:3000", Origins.pairable("http://10.0.2.2:3000"))
        assertNull(Origins.pairable("http://desk.example.org"))
        assertNull(Origins.pairable("https://desk.example.org/duomo"))
        assertNull(Origins.pairable("https://user:pw@desk.example.org"))
        assertNull(Origins.pairable("https://desk.example.org?token=x"))
        assertNull(Origins.pairable("desk.example.org"))
        assertNull(Origins.pairable(""))
    }
}
