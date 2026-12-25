package dev.duomogrid.app

import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** A PDF the desk asks the app to open, because a WebView cannot show one. */
object PdfRequest {
    /** The name of the listener the desk calls; `web/src/nativeFiles.ts` uses the same one. */
    const val LISTENER_NAME = "duomoPdf"

    private const val UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
    private val PATH = Regex("/listings/$UUID/attachments/($UUID)")

    /**
     * The attachment id of a message, or null when the message is refused: it must come from the main frame of the
     * paired origin and be exactly an attachment path, with no origin, query, fragment or further segment.
     */
    fun attachmentId(server: String, sourceOrigin: String, isMainFrame: Boolean, path: String?): String? {
        if (!isMainFrame || !Origins.same(sourceOrigin, server) || path == null) return null
        return PATH.matchEntire(path)?.groupValues?.get(1)
    }
}

/**
 * `GET <server><path>` with the bearer token, into the cache. Redirects are not followed, so the token reaches the
 * paired server and nothing else. The token is never logged, put in a URL or written to a file.
 */
class PdfDownload(
    private val server: String,
    private val token: String,
    private val connect: (URL) -> HttpURLConnection = { it.openConnection() as HttpURLConnection },
) {
    /** The stored file, or null when the server did not hand out a PDF. [path] has passed [PdfRequest]. */
    fun fetch(path: String, attachmentId: String, cacheDir: File): File? {
        var temporary: File? = null
        var conn: HttpURLConnection? = null
        return try {
            conn = connect(URL(server.trimEnd('/') + path))
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 10_000
            conn.readTimeout = 20_000
            conn.setRequestProperty("Accept", "application/pdf")
            conn.setRequestProperty("Authorization", "Bearer $token")
            val type = conn.contentType?.substringBefore(';')?.trim()
            if (conn.responseCode != 200 || !type.equals("application/pdf", ignoreCase = true)) return null
            val target = SharedCache.newFile(cacheDir, SharedCache.PDF, "$attachmentId.pdf")
            val part = File.createTempFile("download", ".part", target.parentFile)
            temporary = part
            conn.inputStream.use { input -> part.outputStream().use { input.copyTo(it) } }
            if (part.renameTo(target)) target else null
        } catch (e: IOException) {
            null
        } finally {
            temporary?.delete()
            conn?.disconnect()
        }
    }
}
