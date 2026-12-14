package dev.duomogrid.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PairResultTest {
    @Test
    fun `parses ok true with non-empty ingestToken as Token`() {
        assertEquals(PairResult.Token("t"), PairResult.parse("""{"ok":true,"ingestToken":"t"}"""))
    }

    @Test
    fun `parses ok true with empty ingestToken as Failed`() {
        val result = PairResult.parse("""{"ok":true,"ingestToken":""}""")
        assertTrue(result is PairResult.Failed)
    }

    @Test
    fun `parses ok false with status 401 as Failed(401)`() {
        assertEquals(PairResult.Failed(401), PairResult.parse("""{"ok":false,"status":401}"""))
    }

    @Test
    fun `parses malformed JSON as Failed`() {
        val result = PairResult.parse("not json")
        assertTrue(result is PairResult.Failed)
    }
}
