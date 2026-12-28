package dev.duomogrid.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

class PairLinkTest {
    private val code = "Ab3_-".repeat(9).take(43)
    private fun link(server: String) = "duomogrid://pair?server=$server"
    private val desk = "https%3A%2F%2Fdesk.example.org"

    @Test
    fun `a server with and without a code`() {
        val plain = PairLink.parse(link(desk))!!
        assertEquals("https://desk.example.org", plain.server)
        assertNull(plain.code)
        val coded = PairLink.parse(link("https%3A%2F%2Fdesk.example.org%3A8443") + "&code=$code")!!
        assertEquals("https://desk.example.org:8443", coded.server)
        assertEquals(code, coded.code)
        assertFalse(code in coded.toString())
    }

    @Test
    fun `an address that cannot be paired is refused`() {
        val refused = listOf(
            "http%3A%2F%2Fdesk.example.org",
            "$desk%2Fpath",
            "https%3A%2F%2Fuser%3Apass%40desk.example.org",
            "$desk%3Fa%3D1",
            "desk.example.org",
            "%zz",
            "",
        )
        for (server in refused) assertNull(server, PairLink.parse(link(server)))
    }

    @Test
    fun `anything else is no code`() {
        val refused = listOf(
            "duomogrid://pair",
            "duomogrid://pair?code=$code",
            link(desk) + "&server=$desk",
            link(desk) + "&code=$code&code=$code",
            link(desk) + "&code=",
            link(desk) + "&code=${code.dropLast(1)}",
            link(desk) + "&code=${code}a",
            link(desk) + "&code=${code.dropLast(1)}%2B",
            link(desk) + "&other=1",
            link(desk) + "#x",
            "duomogrid://pair/x?server=$desk",
            "duomogrid://open?server=$desk",
            "https://pair?server=$desk",
            "https://desk.example.org",
            "WIFI:S:home;;",
            "",
        )
        for (text in refused) assertNull(text, PairLink.parse(text))
    }
}
