package dev.duomogrid.app

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DeskAppTest {
    @Test
    fun `reads the three messages`() {
        assertEquals(DeskMessage.READY, DeskApp.parse("""{"type":"ready"}"""))
        assertEquals(DeskMessage.GATE, DeskApp.parse("""{"type":"gate"}"""))
        assertEquals(DeskMessage.CHANGE_CONNECTION, DeskApp.parse("""{"type":"changeConnection"}"""))
    }

    @Test
    fun `ignores anything else`() {
        for (other in listOf(null, "", "ready", "[]", "{}", """{"type":"other"}""", """{"type":1}""", """{"type":null}""")) {
            assertNull(other, DeskApp.parse(other))
        }
    }

    private fun detail(script: String): JSONObject {
        // Without the tail, substringBeforeLast would hand back everything and JSONObject would ignore the rest.
        assertTrue(script, script.endsWith("}));})();"))
        return JSONObject(script.substringAfter("{detail:").substringBeforeLast("}));})();"))
    }

    @Test
    fun `the answer says platform, version, server and how many wait, and nothing else`() {
        val detail = detail(DeskApp.script("https://duomogrid.example.org", "0.2.1", 3))
        assertEquals(setOf("platform", "version", "server", "waiting"), detail.keys().asSequence().toSet())
        assertEquals("android", detail.getString("platform"))
        assertEquals("0.2.1", detail.getString("version"))
        assertEquals("https://duomogrid.example.org", detail.getString("server"))
        assertEquals(3, detail.getInt("waiting"))
    }

    @Test
    fun `a quote in the server's name stays inside its text`() {
        val server = """https://duo"});alert(1);//.example.org"""
        val script = DeskApp.script(server, "1\"2", 0)
        assertEquals(server, detail(script).getString("server"))
        assertEquals("1\"2", detail(script).getString("version"))
    }

    @Test
    fun `the answer is for the paired origin only`() {
        val script = DeskApp.script("https://duomogrid.example.org", "1", 0)
        assertTrue(script.startsWith("(function(){if(location.origin!=="))
        assertTrue(script.contains("duomogrid.example.org\")return;"))
    }
}
