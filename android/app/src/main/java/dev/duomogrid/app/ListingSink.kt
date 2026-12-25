package dev.duomogrid.app

import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Where a captured listing goes. The same seam as the iOS app; [ServerSink] is the only implementation. */
interface ListingSink {
    /** Save one listing. [body] is `result.listing` from `duomoExtract`, as JSON. */
    fun save(body: String): SaveResult
}

sealed interface SaveResult {
    /** 2xx. [created] is the server's `created` flag: true for a new row, false for an update. */
    data class Saved(val created: Boolean, val figures: ServerFigures? = null) : SaveResult

    /** The server answered and will answer the same again (401, 400, other 4xx). Shown, never retried. */
    data class Rejected(val status: Int, val message: String) : SaveResult

    /** Offline, a timeout, a 5xx or an unreadable status. The listing waits in the outbox. */
    data class Retry(val reason: String) : SaveResult
}

/**
 * `POST <server>/listings` with `Authorization: Bearer <token>`, the body exactly as `extension/popup.js` sends it.
 * The endpoint is an idempotent upsert on (source, externalId), so a resend from the outbox is safe.
 * The token is read per request and never logged, put in a URL or written anywhere else.
 */
class ServerSink(
    private val server: String,
    private val token: () -> String,
    private val connect: (URL) -> HttpURLConnection = { it.openConnection() as HttpURLConnection },
) : ListingSink {

    override fun save(body: String): SaveResult {
        val bearer = token()
        if (bearer.isBlank()) {
            return SaveResult.Rejected(401, PairingStore.NOT_SIGNED_IN)
        }
        val conn = try {
            connect(URL(server.trimEnd('/') + "/listings"))
        } catch (e: IOException) {
            return SaveResult.Retry("The server cannot be reached.")
        }
        return try {
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 10_000
            conn.readTimeout = 20_000
            conn.setRequestProperty("Content-Type", "application/json")
            conn.setRequestProperty("Accept", "application/json")
            conn.setRequestProperty("Authorization", "Bearer $bearer")
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val status = conn.responseCode
            val text = try {
                (if (status < 400) conn.inputStream else conn.errorStream)
                    ?.bufferedReader()?.use { it.readText() }.orEmpty()
            } catch (e: IOException) {
                ""
            }
            classify(status, text)
        } catch (e: IOException) {
            SaveResult.Retry("The server cannot be reached.")
        } finally {
            conn.disconnect()
        }
    }

    companion object {
        fun classify(status: Int, text: String): SaveResult = when {
            // HttpURLConnection reports -1 when it could read no HTTP status, so nothing has answered yet.
            status < 0 -> SaveResult.Retry("The server's answer could not be read.")
            status in 200..299 -> SaveResult.Saved(createdFlag(text), ServerFigures.parse(text))
            status == 408 || status == 429 || status >= 500 -> SaveResult.Retry("The server answered $status.")
            else -> SaveResult.Rejected(status, rejection(status, text))
        }

        private fun createdFlag(text: String): Boolean =
            try {
                JSONObject(text).optBoolean("created", false)
            } catch (e: Exception) {
                false
            }

        private fun rejection(status: Int, text: String): String {
            val detail = try {
                val json = JSONObject(text)
                json.optString("message").ifBlank { json.optString("error") }
            } catch (e: Exception) {
                ""
            }.trim().take(200)
            val lead = when (status) {
                401 -> "The server refused the token (401). Pair the app again."
                400 -> "The server rejected the listing (400)."
                403 -> "The server or its proxy refused the request (403)."
                404 -> "This server has no /listings (404). Check the server URL."
                422 -> "The server kept the stored listing: the page had no price, rent, area or rooms (422)."
                else -> "The server rejected the listing ($status)."
            }
            return if (detail.isEmpty()) lead else "$lead $detail"
        }
    }
}
