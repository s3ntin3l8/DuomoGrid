package dev.duomogrid.app

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.ServerSocket

class ServerCheckTest {
    private val server = ScriptedServer()
    private val elsewhere = ScriptedServer()
    private val check = ServerCheck(timeoutMillis = 2_000)

    @After
    fun stop() {
        server.close()
        elsewhere.close()
    }

    private fun answer(status: Int, body: String = ""): AddressCheck {
        server.status = status
        server.body = body
        return check.address(server.origin)
    }

    private fun pairAnswer(status: Int): TokenCheck {
        server.status = status
        return check.token(server.origin, "tok-123")
    }

    @Test
    fun `asks for the session without a token`() {
        assertEquals(AddressCheck.TOKEN_NEEDED, answer(200, """{"mode":"token"}"""))
        val request = server.requests.single()
        assertEquals("GET /auth/session", request.line)
        assertNull(request.headers["authorization"])
    }

    @Test
    fun `a proxy mode, 401 and 403 are a sign-in page`() {
        assertEquals(AddressCheck.SIGN_IN_PAGE, answer(200, """{"mode":"proxy"}"""))
        assertEquals(AddressCheck.SIGN_IN_PAGE, answer(401))
        assertEquals(AddressCheck.SIGN_IN_PAGE, answer(403))
    }

    @Test
    fun `a redirect is a sign-in page and is not followed`() {
        server.location = "${elsewhere.origin}/login"
        for (status in listOf(301, 302, 303, 307, 308)) assertEquals(AddressCheck.SIGN_IN_PAGE, answer(status))
        assertTrue(elsewhere.requests.isEmpty())
    }

    @Test
    fun `any other answer is not a DuomoGrid`() {
        assertEquals(AddressCheck.NOT_DUOMOGRID, answer(200, "<html>Welcome</html>"))
        assertEquals(AddressCheck.NOT_DUOMOGRID, answer(200, """{"mode":"other"}"""))
        assertEquals(AddressCheck.NOT_DUOMOGRID, answer(200, "{}"))
        assertEquals(AddressCheck.NOT_DUOMOGRID, answer(404))
        assertEquals(AddressCheck.NOT_DUOMOGRID, answer(500))
    }

    @Test
    fun `nothing listening, or a silent server, is no answer`() {
        val free = ServerSocket(0).use { it.localPort }
        assertEquals(AddressCheck.NO_ANSWER, check.address("http://127.0.0.1:$free"))
        assertEquals(TokenCheck.NO_ANSWER, check.token("http://127.0.0.1:$free", "tok-123"))
        ServerSocket(0).use {
            assertEquals(AddressCheck.NO_ANSWER, ServerCheck(timeoutMillis = 200).address("http://127.0.0.1:${it.localPort}"))
        }
    }

    @Test
    fun `posts the token as a bearer header`() {
        assertEquals(TokenCheck.ACCEPTED, pairAnswer(200))
        val request = server.requests.single()
        assertEquals("POST /auth/pair", request.line)
        assertEquals("Bearer tok-123", request.headers["authorization"])
        // Without it Android sends a form type, and the server answers 415.
        assertEquals("application/json", request.headers["content-type"])
        assertEquals("{}", request.body)
    }

    @Test
    fun `reads each answer to a token`() {
        assertEquals(TokenCheck.REFUSED, pairAnswer(401))
        assertEquals(TokenCheck.NOT_CONFIGURED, pairAnswer(503))
        assertEquals(TokenCheck.SIGN_IN_PAGE, pairAnswer(403))
        assertEquals(TokenCheck.NOT_DUOMOGRID, pairAnswer(404))
        assertEquals(TokenCheck.NOT_DUOMOGRID, pairAnswer(500))
    }

    @Test
    fun `the token never follows a redirect to another origin`() {
        server.location = "${elsewhere.origin}/auth/pair"
        for (status in listOf(302, 307, 308)) assertEquals(TokenCheck.SIGN_IN_PAGE, pairAnswer(status))
        assertTrue(elsewhere.requests.isEmpty())
    }

    @Test
    fun `a token that no header can carry is refused without a request`() {
        assertEquals(TokenCheck.REFUSED, check.token(server.origin, "tok\nX-Other: 1"))
        assertEquals(TokenCheck.REFUSED, check.token(server.origin, "tök"))
        assertEquals(TokenCheck.REFUSED, check.token(server.origin, ""))
        assertTrue(server.requests.isEmpty())
    }

    @Test
    fun `an address without a scheme gets https`() {
        assertEquals("https://desk.example.org", ServerCheck.origin(" desk.example.org/ "))
        assertEquals("https://desk.example.org:8443", ServerCheck.origin("desk.example.org:8443"))
        assertEquals("http://localhost:3000", ServerCheck.origin("http://localhost:3000"))
        assertNull(ServerCheck.origin("http://desk.example.org"))
        assertNull(ServerCheck.origin("desk.example.org/duomo"))
        assertNull(ServerCheck.origin("user:pw@desk.example.org"))
        assertNull(ServerCheck.origin("  "))
    }
}
