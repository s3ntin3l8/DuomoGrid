package dev.duomogrid.app

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.URLEncoder
import java.util.concurrent.Executor

/** The server step after a scan of the desk's QR code. */
class ScannedSetupTest {
    private val server = ScriptedServer()
    private val waiting = ArrayDeque<Runnable>()
    private val stored = mutableListOf<Pairing>()
    private val code = "c".repeat(43)

    @After
    fun stop() = server.close()

    private val setup = Setup(
        paired = null,
        restored = null,
        check = ServerCheck(timeoutMillis = 2_000),
        background = { waiting.addLast(it) },
        main = Executor { it.run() },
        onChange = {},
        onPaired = { pairing, _ -> stored += pairing },
        onCancel = {},
    ).apply { start() }

    private fun link(code: String? = this.code) =
        "duomogrid://pair?server=" + URLEncoder.encode(server.origin, "UTF-8") + code?.let { "&code=$it" }.orEmpty()

    private fun answer() {
        while (waiting.isNotEmpty()) waiting.removeFirst().run()
    }

    private fun submit(status: Int = 200, body: String = """{"ingestToken":"tok-123"}""") {
        server.status = status
        server.body = body
        setup.submitAddress()
        answer()
    }

    @Test
    fun `a scan contacts no server until Continue`() {
        setup.scanned(link())
        answer()
        assertEquals(server.origin, setup.address)
        assertEquals(server.origin.removePrefix("http://"), setup.scannedHost)
        assertTrue(waiting.isEmpty())
        assertTrue(server.requests.isEmpty())
    }

    @Test
    fun `a claimed token is stored`() {
        setup.scanned(link())
        submit()
        assertEquals(listOf(Pairing(server.origin, "tok-123")), stored)
        val request = server.requests.single()
        assertEquals("POST /auth/claim", request.line)
        assertEquals("""{"code":"$code"}""", request.body)
        assertEquals("application/json", request.headers["content-type"])
    }

    @Test
    fun `an expired code stores nothing and is dropped`() {
        setup.scanned(link())
        submit(status = 404)
        assertEquals(SetupProblem.CODE_EXPIRED, setup.problem)
        assertNull(setup.scannedHost)
        assertTrue(stored.isEmpty())
    }

    @Test
    fun `a redirect is not followed and stores nothing`() {
        server.location = "${server.origin}/elsewhere"
        setup.scanned(link())
        submit(status = 307)
        assertEquals(SetupProblem.CODE_SIGN_IN_PAGE, setup.problem)
        assertEquals(1, server.requests.size)
        assertTrue(stored.isEmpty())
    }

    @Test
    fun `an answer without a token stores nothing`() {
        setup.scanned(link())
        submit(body = """{"ingestToken":""}""")
        assertEquals(SetupProblem.NOT_DUOMOGRID, setup.problem)
        assertTrue(stored.isEmpty())
    }

    @Test
    fun `a server in trouble keeps the code for another try`() {
        setup.scanned(link())
        submit(status = 502)
        assertEquals(SetupProblem.NO_ANSWER, setup.problem)
        submit()
        assertEquals("tok-123", stored.single().token)
    }

    @Test
    fun `a refused scan drops the code of the scan before`() {
        setup.scanned(link())
        setup.scanned("https://example.org")
        assertNull(setup.scannedHost)
        submit(body = """{"mode":"token"}""")
        assertEquals("GET /auth/session", server.requests.single().line)
    }

    @Test
    fun `an edited address sends no code`() {
        setup.scanned(link())
        setup.typed("${server.origin}0")
        setup.typed(server.origin)
        assertNull(setup.scannedHost)
        submit(body = """{"mode":"token"}""")
        assertEquals("GET /auth/session", server.requests.single().line)
        assertEquals("", server.requests.single().body)
        assertEquals(SetupStep.TOKEN, setup.step)
    }

    @Test
    fun `without a code Continue goes on as with a typed address`() {
        setup.scanned(link(code = null))
        submit(body = """{"mode":"proxy"}""")
        assertEquals("GET /auth/session", server.requests.single().line)
        assertEquals(listOf(Pairing(server.origin, "")), stored)
    }

    @Test
    fun `a foreign code and a missing scanner say so and leave the address`() {
        setup.typed("desk.example.org")
        setup.scanned("https://example.org")
        assertEquals(SetupProblem.NOT_A_CODE, setup.problem)
        setup.noScanner()
        assertEquals(SetupProblem.NO_SCANNER, setup.problem)
        assertEquals("desk.example.org", setup.address)
    }

    @Test
    fun `a scan that arrives after the screens are gone is ignored`() {
        setup.close()
        setup.scanned(link())
        assertNull(setup.scannedHost)
        assertEquals("", setup.address)
    }
}
