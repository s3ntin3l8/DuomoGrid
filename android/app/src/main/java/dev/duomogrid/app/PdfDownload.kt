package dev.duomogrid.app

import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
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

/** The server's own limit for an upload (`ATTACHMENT_MAX_BYTES`). */
private const val MAX_PDF_BYTES = 25L * 1024 * 1024

/**
 * `GET <server><path>` with the bearer token, into the cache. Redirects are not followed, so the token reaches the
 * paired server and nothing else. The token is never logged, put in a URL or written to a file.
 */
class PdfDownload(
    private val server: String,
    private val token: String,
    private val maxBytes: Long = MAX_PDF_BYTES,
    private val connect: (URL) -> HttpURLConnection = { it.openConnection() as HttpURLConnection },
) {
    /** The stored file, or null when the server did not hand out a PDF of at most [maxBytes]. [path] has passed [PdfRequest]. */
    fun fetch(path: String, attachmentId: String, cacheDir: File): File? =
        TokenDownload(server, token, maxBytes, connect).fetch(path, "application/pdf") {
            SharedCache.newFile(cacheDir, SharedCache.PDF, "$attachmentId.pdf")
        }
}

/** The download of [PdfDownload] and [ExportDownload]. */
class TokenDownload(
    private val server: String,
    private val token: String,
    private val maxBytes: Long,
    private val connect: (URL) -> HttpURLConnection,
) {
    /**
     * The stored file, or null when the answer is not a 200 of [mimeType] and at most [maxBytes]. [target] names
     * the file from the answer's headers.
     */
    fun fetch(path: String, mimeType: String, target: (HttpURLConnection) -> File): File? {
        var temporary: File? = null
        var conn: HttpURLConnection? = null
        return try {
            conn = connect(URL(server.trimEnd('/') + path))
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 10_000
            conn.readTimeout = 20_000
            conn.setRequestProperty("Accept", mimeType)
            conn.setRequestProperty("Authorization", "Bearer $token")
            val type = conn.contentType?.substringBefore(';')?.trim()
            if (conn.responseCode != 200 || !type.equals(mimeType, ignoreCase = true)) return null
            if (conn.contentLengthLong > maxBytes) return null
            val file = target(conn)
            val part = File.createTempFile("download", ".part", file.parentFile)
            temporary = part
            val whole = conn.inputStream.use { input -> part.outputStream().use { copyCapped(input, it) } }
            if (!whole) return null
            if (part.renameTo(file)) file else null
        } catch (e: IOException) {
            null
        } finally {
            temporary?.delete()
            conn?.disconnect()
        }
    }

    /** False as soon as [input] turns out longer than [maxBytes]; the length header may be missing or wrong. */
    private fun copyCapped(input: InputStream, output: OutputStream): Boolean {
        val buffer = ByteArray(16 * 1024)
        var total = 0L
        while (true) {
            val read = input.read(buffer)
            if (read < 0) return true
            total += read
            if (total > maxBytes) return false
            output.write(buffer, 0, read)
        }
    }
}
