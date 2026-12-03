package dev.duomogrid.app

import org.junit.Assert.assertEquals
import org.junit.Test

class DeskTokenTest {
    @Test
    fun `quotes the token as a JS string literal`() {
        assertEquals(
            "try { localStorage.setItem(\"duomo.token\", \"a\\\"b<\\/script>\"); } catch (e) {}",
            DeskToken.documentStartScript("a\"b</script>"),
        )
    }
}
