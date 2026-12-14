package dev.duomogrid.app

import org.junit.Assert.assertTrue
import org.junit.Test

class DeskPairTest {
    @Test
    fun `script calls auth session and POST auth pair and sends authorization only outside proxy mode with a token`() {
        val script = DeskPair.SCRIPT
        assertTrue(script.contains("\"/auth/session\""))
        assertTrue(script.contains("\"/auth/pair\""))
        assertTrue(script.contains("method: \"POST\""))
        assertTrue(script.contains("session.mode === \"proxy\" || !token ? {} : { authorization:"))
        assertTrue(script.contains("${DeskPair.LISTENER_NAME}.postMessage(JSON.stringify("))
    }
}
