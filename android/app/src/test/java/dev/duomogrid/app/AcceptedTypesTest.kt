package dev.duomogrid.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AcceptedTypesTest {
    private val desk = listOf("image/jpeg", "image/png", "image/webp", "application/pdf")

    @Test
    fun readsTheDesksListSplitOrWhole() {
        assertEquals(desk, AcceptedTypes.of(desk.toTypedArray()).mimeTypes)
        assertEquals(desk, AcceptedTypes.of(arrayOf(desk.joinToString(", "))).mimeTypes)
        assertEquals("*/*", AcceptedTypes.of(desk.toTypedArray()).intentType)
        assertTrue(AcceptedTypes.of(desk.toTypedArray()).takesPhoto)
    }

    @Test
    fun mapsExtensionsAndDropsWhatItDoesNotKnow() {
        assertEquals(listOf("application/pdf", "image/jpeg"), AcceptedTypes.of(arrayOf(".PDF", ".jpg", ".jpeg", ".xyz")).mimeTypes)
    }

    @Test
    fun takesAnyFileWhenNothingUsableIsNamed() {
        for (accept in listOf(null, emptyArray(), arrayOf(""), arrayOf(".xyz"))) {
            assertEquals(listOf("*/*"), AcceptedTypes.of(accept).mimeTypes)
        }
    }

    @Test
    fun narrowsThePickerAndOffersTheCameraOnlyForPhotos() {
        val pdf = AcceptedTypes.of(arrayOf("application/pdf"))
        assertEquals("application/pdf", pdf.intentType)
        assertFalse(pdf.takesPhoto)
        val images = AcceptedTypes.of(arrayOf("image/png", "image/jpeg"))
        assertEquals("image/*", images.intentType)
        assertTrue(images.takesPhoto)
        assertFalse(AcceptedTypes.of(arrayOf("image/png")).takesPhoto)
    }
}
