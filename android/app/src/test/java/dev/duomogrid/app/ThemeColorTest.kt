package dev.duomogrid.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemeColorTest {
    @Test
    fun readsHexColours() {
        assertEquals(0xFFFAF7F1.toInt(), ThemeColor.parse("#faf7f1"))
        assertEquals(0xFF1F1B16.toInt(), ThemeColor.parse(" #1F1B16 "))
        assertEquals(0xFFFFAA00.toInt(), ThemeColor.parse("#fa0"))
    }

    @Test
    fun refusesEverythingElse() {
        for (refused in listOf(null, "", "faf7f1", "#faf7f", "#faf7f1ff", "rgb(0, 0, 0)", "black")) {
            assertNull(refused, ThemeColor.parse(refused))
        }
    }

    @Test
    fun picksTheIconsForTheDeskSheets() {
        assertTrue(ThemeColor.needsDarkIcons(ThemeColor.parse("#faf7f1")!!))
        assertFalse(ThemeColor.needsDarkIcons(ThemeColor.parse("#1f1b16")!!))
        assertTrue(ThemeColor.needsDarkIcons(ThemeColor.parse("#ffffff")!!))
        assertFalse(ThemeColor.needsDarkIcons(ThemeColor.parse("#000000")!!))
    }
}
