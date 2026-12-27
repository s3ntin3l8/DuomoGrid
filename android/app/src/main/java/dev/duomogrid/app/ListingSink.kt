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
    data class Rejected(val status: Int, val message: UiText) : SaveResult

    /** Offline, a timeout, a 5xx or an unreadable status. The listing waits in the outbox. */
    data class Retry(val reason: UiText) : SaveResult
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

    override fun save(body: String): SaveResult = post("/listings", body)

    /**
     * `POST <server>/listings/offline` with the identity of a gone listing. [SaveResult.Saved] means the server has
     * the report. It is never queued: sharing the link again reports again.
     */
    fun reportOffline(identity: String): SaveResult = post("/listings/offline", identity)

    private fun post(path: String, body: String): SaveResult {
        val bearer = token()
        if (bearer.isBlank()) {
            return SaveResult.Rejected(401, UiText(R.string.share_not_signed_in))
        }
        val conn = try {
            connect(URL(server.trimEnd('/') + path))
        } catch (e: IOException) {
            return SaveResult.Retry(UiText(R.string.save_unreachable))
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
            SaveResult.Retry(UiText(R.string.save_unreachable))
        } finally {
            conn.disconnect()
        }
    }

    companion object {
        fun classify(status: Int, text: String): SaveResult = when {
            // HttpURLConnection reports -1 when it could read no HTTP status, so nothing has answered yet.
            status < 0 -> SaveResult.Retry(UiText(R.string.save_no_status))
            status in 200..299 -> SaveResult.Saved(createdFlag(text), ServerFigures.parse(text))
            status == 408 || status == 429 || status >= 500 -> SaveResult.Retry(UiText(R.string.save_server_answered, listOf(status)))
            else -> SaveResult.Rejected(status, rejection(status, text))
        }

        private fun createdFlag(text: String): Boolean =
            try {
                JSONObject(text).optBoolean("created", false)
            } catch (e: Exception) {
                false
            }

        private fun rejection(status: Int, text: String): UiText {
            val detail = try {
                val json = JSONObject(text)
                json.optString("message").ifBlank { json.optString("error") }
            } catch (e: Exception) {
                ""
            }.trim().take(200)
            return when (status) {
                401 -> UiText(R.string.save_refused_token, detail = detail)
                400 -> UiText(R.string.save_rejected_400, detail = detail)
                403 -> UiText(R.string.save_refused_403, detail = detail)
                404 -> UiText(R.string.save_no_listings, detail = detail)
                422 -> UiText(R.string.save_kept_stored, detail = detail)
                else -> UiText(R.string.save_rejected, listOf(status), detail)
            }
        }
    }
}
