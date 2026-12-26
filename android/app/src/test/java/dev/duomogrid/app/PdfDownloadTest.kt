package dev.duomogrid.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

class PdfDownloadTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val server = "https://duomo.example.org"
    private val id = "0f8fad5b-d9cb-469f-a165-70867728950e"
    private val path = "/listings/7c9e6679-7425-40de-944b-e07fc1f90ae7/attachments/$id"

    private fun ask(path: String?, origin: String = server, mainFrame: Boolean = true) =
        PdfRequest.attachmentId(server, origin, mainFrame, path)

    @Test
    fun acceptsAnAttachmentPathFromThePairedOrigin() {
        assertEquals(id, ask(path))
        assertEquals(id, ask(path, "$server:443"))
    }

    @Test
    fun refusesAnotherOriginOrAFrame() {
        assertNull(ask(path, "https://login.example.org"))
        assertNull(ask(path, "http://duomo.example.org"))
        assertNull(ask(path, "null"))
        assertNull(ask(path, mainFrame = false))
    }

    @Test
    fun refusesAnythingButTheExactPath() {
        val refused = listOf(
            null,
            "",
            "$server$path",
            "https://evil.example.org$path",
            "//evil.example.org$path",
            "@evil.example.org$path",
            "$path/",
            "$path/extra",
            "/api$path",
            "$path?token=1",
            "$path#x",
            "$path\n",
            "/listings/../attachments/$id",
            "/listings/7c9e6679-7425-40de-944b-e07fc1f90ae7/attachments/..",
            "$path/../../x",
            "/listings/1/attachments/2",
        )
        for (value in refused) assertNull(value, ask(value))
    }

    private class Answer(url: URL, private val status: Int, private val type: String) : HttpURLConnection(url) {
        val sent = mutableMapOf<String, String>()
        override fun setRequestProperty(key: String, value: String) {
            sent[key] = value
        }
        override fun getResponseCode() = status
        override fun getContentType() = type
        override fun getInputStream(): InputStream = "%PDF-1.7".byteInputStream()
        override fun connect() = Unit
        override fun disconnect() = Unit
        override fun usingProxy() = false
    }

    private fun fetch(status: Int, type: String = "application/pdf", seen: (Answer) -> Unit = {}): File? =
        PdfDownload(server, "secret") { url -> Answer(url, status, type).also(seen) }.fetch(path, id, folder.root)

    @Test
    fun sendsTheTokenToThePairedServerWithoutFollowingRedirects() {
        var answer: Answer? = null
        val file = fetch(200) { answer = it }!!
        assertEquals("%PDF-1.7", file.readText())
        assertEquals("$id.pdf", file.name)
        assertEquals("$server$path", answer!!.url.toString())
        assertEquals("Bearer secret", answer!!.sent["Authorization"])
        assertEquals(false, answer!!.instanceFollowRedirects)
        assertEquals(listOf("$id.pdf"), File(folder.root, SharedCache.PDF).list()!!.toList())
    }

    @Test
    fun keepsNothingButAPdfAnswer() {
        assertNull(fetch(302))
        assertNull(fetch(404))
        assertNull(fetch(200, "text/html"))
    }

    @Test
    fun keepsNothingLongerThanTheLimit() {
        fun capped(maxBytes: Long) =
            PdfDownload(server, "secret", maxBytes) { url -> Answer(url, 200, "application/pdf") }.fetch(path, id, folder.root)
        assertNull(capped(7))
        assertEquals(emptyList<String>(), File(folder.root, SharedCache.PDF).list()!!.toList())
        assertEquals("%PDF-1.7", capped(8)!!.readText())
    }

    @Test
    fun prunesOnlyWhatIsOlderThanADay() {
        val now = 10L * 24 * 60 * 60 * 1000
        val old = SharedCache.newFile(folder.root, SharedCache.CAMERA, "old.jpg").apply { writeText("x") }
        val recent = SharedCache.newFile(folder.root, SharedCache.PDF, "new.pdf").apply { writeText("x") }
        old.setLastModified(now - 25L * 60 * 60 * 1000)
        recent.setLastModified(now - 23L * 60 * 60 * 1000)
        SharedCache.prune(folder.root, now)
        assertEquals(false, old.exists())
        assertEquals(true, recent.exists())
    }
}
