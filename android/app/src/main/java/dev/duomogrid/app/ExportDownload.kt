package dev.duomogrid.app

import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/** The shortlist export the desk asks the app to save, because a WebView saves no blob link. */
object ExportRequest {
    /** The name of the listener the desk calls; `web/src/nativeFiles.ts` uses the same one. */
    const val LISTENER_NAME = "duomoExport"

    /**
     * The format of a message, or null when the message is refused: it must come from the main frame of the paired
     * origin and be exactly one of the two export addresses.
     */
    fun format(server: String, sourceOrigin: String, isMainFrame: Boolean, path: String?): ExportFormat? {
        if (!isMainFrame || !Origins.same(sourceOrigin, server)) return null
        return ExportFormat.entries.firstOrNull { it.path == path }
    }
}

enum class ExportFormat(val extension: String, val mimeType: String) {
    CSV("csv", "text/csv"),
    JSON("json", "application/json");

    val path get() = "/listings/export?format=$extension"
}

/** Far above any shortlist; a longer answer is not one. */
private const val MAX_EXPORT_BYTES = 50L * 1024 * 1024

/** `GET <server><path of the format>` with the bearer token, into the cache, on the rules of [TokenDownload]. */
class ExportDownload(
    private val server: String,
    private val token: String,
    private val connect: (URL) -> HttpURLConnection = { it.openConnection() as HttpURLConnection },
) {
    /** The stored file, named as the server names it, or null when the server did not hand one out. */
    fun fetch(format: ExportFormat, cacheDir: File): File? =
        TokenDownload(server, token, MAX_EXPORT_BYTES, connect).fetch(format.path, format.mimeType) { answer ->
            SharedCache.newFile(cacheDir, SharedCache.EXPORT, name(format, answer.getHeaderField("Content-Disposition")))
        }

    /** Only a name of the server's own shape is taken, so a header can never name another place. */
    private fun name(format: ExportFormat, disposition: String?): String {
        val expected = Regex("filename=\"(duomogrid-\\d{4}-\\d{2}-\\d{2}\\.${format.extension})\"")
        return disposition?.let { expected.find(it) }?.groupValues?.get(1) ?: "duomogrid.${format.extension}"
    }
}
