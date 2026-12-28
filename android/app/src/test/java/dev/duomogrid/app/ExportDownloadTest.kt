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

class ExportDownloadTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val server = "https://duomo.example.org"
    private val csv = "/listings/export?format=csv"

    private fun ask(path: String?, origin: String = server, mainFrame: Boolean = true) =
        ExportRequest.format(server, origin, mainFrame, path)

    @Test
    fun acceptsTheTwoExportAddressesFromThePairedOrigin() {
        assertEquals(ExportFormat.CSV, ask(csv))
        assertEquals(ExportFormat.JSON, ask("/listings/export?format=json", "$server:443"))
    }

    @Test
    fun refusesAnotherOriginOrAFrame() {
        assertNull(ask(csv, "https://login.example.org"))
        assertNull(ask(csv, "http://duomo.example.org"))
        assertNull(ask(csv, "null"))
        assertNull(ask(csv, mainFrame = false))
    }

    @Test
    fun refusesAnyOtherPath() {
        val refused = listOf(
            null,
            "",
            "/listings",
            "/listings/export",
            "/listings/export?format=xml",
            "/listings/export?format=CSV",
            "$csv&token=1",
            "$csv#x",
            "$csv\n",
            "/api$csv",
            "$server$csv",
            "//evil.example.org$csv",
            "/listings/x/../export?format=csv",
        )
        for (value in refused) assertNull(value, ask(value))
    }

    private class Answer(url: URL, private val status: Int, private val type: String, private val disposition: String?) :
        HttpURLConnection(url) {
        val sent = mutableMapOf<String, String>()
        override fun setRequestProperty(key: String, value: String) {
            sent[key] = value
        }
        override fun getResponseCode() = status
        override fun getContentType() = type
        override fun getHeaderField(name: String) = disposition.takeIf { name == "Content-Disposition" }
        override fun getInputStream(): InputStream = "title\n".byteInputStream()
        override fun connect() = Unit
        override fun disconnect() = Unit
        override fun usingProxy() = false
    }

    private fun fetch(
        status: Int = 200,
        type: String = "text/csv; charset=utf-8",
        disposition: String? = "attachment; filename=\"duomogrid-2026-12-28.csv\"",
        seen: (Answer) -> Unit = {},
    ): File? = ExportDownload(server, "secret") { url -> Answer(url, status, type, disposition).also(seen) }
        .fetch(ExportFormat.CSV, folder.root)

    @Test
    fun sendsTheTokenWithoutFollowingRedirectsAndKeepsTheServersName() {
        var answer: Answer? = null
        val file = fetch { answer = it }!!
        assertEquals("title\n", file.readText())
        assertEquals("duomogrid-2026-12-28.csv", file.name)
        assertEquals(File(folder.root, SharedCache.EXPORT), file.parentFile)
        assertEquals("$server$csv", answer!!.url.toString())
        assertEquals("Bearer secret", answer!!.sent["Authorization"])
        assertEquals(false, answer!!.instanceFollowRedirects)
    }

    @Test
    fun takesNoOtherNameFromTheAnswer() {
        for (disposition in listOf(null, "attachment", "attachment; filename=\"../../duomogrid-2026-12-28.csv\"")) {
            assertEquals("duomogrid.csv", fetch(disposition = disposition)!!.name)
        }
    }

    @Test
    fun keepsNothingButTheExport() {
        assertNull(fetch(status = 302))
        assertNull(fetch(status = 401))
        assertNull(fetch(type = "text/html"))
    }

    @Test
    fun anExportIsPrunedAfterADay() {
        val now = 10L * 24 * 60 * 60 * 1000
        val old = SharedCache.newFile(folder.root, SharedCache.EXPORT, "duomogrid.csv").apply { writeText("x") }
        old.setLastModified(now - 25L * 60 * 60 * 1000)
        SharedCache.prune(folder.root, now)
        assertEquals(false, old.exists())
    }
}
