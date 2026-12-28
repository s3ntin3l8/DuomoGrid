package dev.duomogrid.app

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.Executor

class SetupTest {
    private val server = ScriptedServer()
    /** The checks wait here until [answer], so a test can act while one is on its way. */
    private val waiting = ArrayDeque<Runnable>()
    private val stored = mutableListOf<Pair<Pairing, Boolean>>()
    private var cancelled = 0

    @After
    fun stop() = server.close()

    private fun setup(paired: Pairing? = null, restored: SavedSetup? = null) = Setup(
        paired = paired,
        restored = restored,
        check = ServerCheck(timeoutMillis = 2_000),
        background = { waiting.addLast(it) },
        main = Executor { it.run() },
        onChange = {},
        onPaired = { pairing, clear -> stored += pairing to clear },
        onCancel = { cancelled++ },
    )

    private fun answer() {
        while (waiting.isNotEmpty()) waiting.removeFirst().run()
    }

    private fun Setup.submit(address: String, status: Int = 200, body: String = """{"mode":"token"}""") {
        server.status = status
        server.body = body
        typed(address)
        submitAddress()
        answer()
    }

    private fun Setup.connect(token: String, status: Int) {
        server.status = status
        submitToken(token)
        answer()
    }

    private fun onToken(paired: Pairing? = null) = setup(paired).also {
        answer()
        it.start()
        it.submit(server.origin)
    }

    @Test
    fun `an accepted token stores the pairing`() {
        val setup = onToken()
        assertEquals(SetupStep.TOKEN, setup.step)
        assertTrue(stored.isEmpty())
        setup.connect(" tok-123 ", 200)
        assertEquals(listOf(Pairing(server.origin, "tok-123") to false), stored)
    }

    @Test
    fun `a refused token stores nothing`() {
        val setup = onToken()
        setup.connect("wrong", 401)
        assertEquals(SetupProblem.TOKEN_REFUSED, setup.problem)
        setup.connect("any", 503)
        assertEquals(SetupProblem.NOT_CONFIGURED, setup.problem)
        assertTrue(stored.isEmpty())
        assertFalse(setup.busy)
    }

    @Test
    fun `an empty token says so and asks nothing`() {
        val setup = onToken()
        val asked = server.requests.size
        setup.connect("  ", 200)
        assertEquals(SetupProblem.NO_TOKEN, setup.problem)
        assertEquals(asked, server.requests.size)
        assertTrue(stored.isEmpty())
    }

    @Test
    fun `a sign-in page stores the pairing without a token`() {
        setup().apply { start() }.submit(server.origin, body = """{"mode":"proxy"}""")
        assertEquals(listOf(Pairing(server.origin, "") to false), stored)
    }

    @Test
    fun `an address that fails the check stores nothing and stays`() {
        val setup = setup().apply { start() }
        setup.submit(server.origin, status = 404)
        assertEquals(SetupProblem.NOT_DUOMOGRID, setup.problem)
        setup.submit("http://desk.example.org")
        assertEquals(SetupProblem.BAD_ADDRESS, setup.problem)
        assertEquals(SetupStep.SERVER, setup.step)
        assertTrue(stored.isEmpty())
    }

    @Test
    fun `web data is deleted only for another origin`() {
        setup(Pairing(server.origin, "old")).also { answer() }.submit(server.origin, body = """{"mode":"proxy"}""")
        assertFalse(stored.single().second)
        stored.clear()
        setup(Pairing("https://desk.example.org", "old")).also { answer() }
            .submit(server.origin, body = """{"mode":"proxy"}""")
        assertTrue(stored.single().second)
    }

    @Test
    fun `a second tap while waiting sends nothing`() {
        val setup = setup().apply { start() }
        setup.typed(server.origin)
        setup.submitAddress()
        setup.submitAddress()
        assertEquals(1, waiting.size)
        assertTrue(setup.busy)
    }

    @Test
    fun `editing the address drops the check that is on its way`() {
        val setup = setup().apply { start() }
        server.body = """{"mode":"proxy"}"""
        setup.typed(server.origin)
        setup.submitAddress()
        setup.typed("desk.example.org")
        assertFalse(setup.busy)
        answer()
        assertTrue(stored.isEmpty())
    }

    @Test
    fun `an answer after back, cancel or close is ignored`() {
        val leave = listOf<Setup.() -> Unit>({ back() }, { cancel() }, { close() })
        for (action in leave) {
            val setup = onToken(Pairing("https://desk.example.org", "old"))
            server.status = 200
            setup.submitToken("tok-123")
            setup.action()
            answer()
        }
        val setup = setup().apply { start() }
        server.body = """{"mode":"proxy"}"""
        setup.typed(server.origin)
        setup.submitAddress()
        setup.back()
        answer()
        assertEquals(SetupStep.WELCOME, setup.step)
        assertTrue(stored.isEmpty())
    }

    @Test
    fun `back goes one step, and from the address to the desk when there is a pairing`() {
        val first = onToken()
        assertTrue(first.back())
        assertEquals(SetupStep.SERVER, first.step)
        assertEquals(server.origin, first.address)
        assertTrue(first.back())
        assertEquals(SetupStep.WELCOME, first.step)
        assertFalse(first.back())

        val again = setup(Pairing("https://desk.example.org", "t"))
        assertEquals("https://desk.example.org", again.address)
        assertTrue(again.back())
        assertEquals(1, cancelled)
    }

    @Test
    fun `a token instead is offered for the paired server with a sign-in page`() {
        server.status = 302
        val setup = setup(Pairing(server.origin, ""))
        answer()
        assertTrue(setup.offersTokenInstead)
        setup.typed("desk.example.org")
        assertFalse(setup.offersTokenInstead)
        setup.typed(server.origin)
        setup.enterTokenInstead()
        assertEquals(SetupStep.TOKEN, setup.step)
        setup.connect("tok-123", 200)
        assertEquals(listOf(Pairing(server.origin, "tok-123") to false), stored)
    }

    @Test
    fun `no token instead without a sign-in page or on the first connection`() {
        server.body = """{"mode":"token"}"""
        val again = setup(Pairing(server.origin, "t"))
        answer()
        assertFalse(again.offersTokenInstead)
        assertFalse(setup().apply { start() }.offersTokenInstead)
    }

    @Test
    fun `a recreation keeps the step and the address`() {
        val saved = onToken().saved()
        val restored = setup(restored = saved)
        assertEquals(SetupStep.TOKEN, restored.step)
        assertEquals(server.origin, restored.address)
        assertNull(restored.problem)
        restored.connect("tok-123", 200)
        assertEquals(server.origin, stored.single().first.server)
    }
}
