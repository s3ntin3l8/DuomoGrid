package dev.duomogrid.app

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** What `GET <origin>/auth/session` says about an address. */
enum class AddressCheck {
    /** A DuomoGrid without a sign-in page: the user has to type its access token. */
    TOKEN_NEEDED,

    /** A sign-in page stands in front. The desk opens without a token and the user signs in there. */
    SIGN_IN_PAGE,
    NOT_DUOMOGRID,
    NO_ANSWER,
}

/** What `POST <origin>/auth/pair` says about a typed token. */
enum class TokenCheck {
    ACCEPTED,
    REFUSED,

    /** The server has no `INGEST_TOKEN` set. */
    NOT_CONFIGURED,

    /** The request was answered by a sign-in page, so the token never reached the server. */
    SIGN_IN_PAGE,
    NOT_DUOMOGRID,
    NO_ANSWER,
}

/** What `POST <origin>/auth/claim` says about a scanned one-time code. */
sealed interface ClaimAnswer {
    /** Not a data class: its text form must not hold the token. */
    class Token(val token: String) : ClaimAnswer

    /** Unknown, used or older than five minutes. */
    data object Expired : ClaimAnswer
    data object SignInPage : ClaimAnswer
    data object NotDuomoGrid : ClaimAnswer
    data object NoAnswer : ClaimAnswer
}

/**
 * Asks a server whether it can be paired with. Blocking, so never on the main thread. A redirect is never followed:
 * the token and the one-time code reach the origin they were typed or scanned for and no other. Nothing here logs.
 */
class ServerCheck(
    private val timeoutMillis: Int = 10_000,
    private val connect: (URL) -> HttpURLConnection = { it.openConnection() as HttpURLConnection },
) {
    fun address(origin: String): AddressCheck = request(origin, "/auth/session", AddressCheck.NO_ANSWER) { conn ->
        when (val status = conn.responseCode) {
            200 -> when (mode(conn)) {
                "token" -> AddressCheck.TOKEN_NEEDED
                "proxy" -> AddressCheck.SIGN_IN_PAGE
                else -> AddressCheck.NOT_DUOMOGRID
            }
            in REDIRECTS, 401, 403 -> AddressCheck.SIGN_IN_PAGE
            // HttpURLConnection reports -1 when it could read no HTTP status.
            else -> if (status < 0) AddressCheck.NO_ANSWER else AddressCheck.NOT_DUOMOGRID
        }
    }

    fun token(origin: String, token: String): TokenCheck {
        // Not sendable in a header. The platform's refusal would be an exception that quotes the token.
        if (token.isEmpty() || token.any { it !in ' '..'~' }) return TokenCheck.REFUSED
        return request(origin, "/auth/pair", TokenCheck.NO_ANSWER) { conn ->
            conn.requestMethod = "POST"
            conn.setRequestProperty("Authorization", "Bearer $token")
            // Android gives a POST without a type the form one, which the server refuses with 415 before it looks
            // at the token.
            conn.setRequestProperty("Content-Type", "application/json")
            conn.doOutput = true
            conn.outputStream.use { it.write("{}".toByteArray()) }
            when (val status = conn.responseCode) {
                200 -> TokenCheck.ACCEPTED
                401 -> TokenCheck.REFUSED
                503 -> TokenCheck.NOT_CONFIGURED
                in REDIRECTS, 403 -> TokenCheck.SIGN_IN_PAGE
                else -> if (status < 0) TokenCheck.NO_ANSWER else TokenCheck.NOT_DUOMOGRID
            }
        }
    }

    /** Trades a one-time code for the token. The server answers that once. */
    fun claim(origin: String, code: String): ClaimAnswer =
        request<ClaimAnswer>(origin, "/auth/claim", ClaimAnswer.NoAnswer) { conn ->
            conn.requestMethod = "POST"
            conn.setRequestProperty("Content-Type", "application/json")
            conn.doOutput = true
            conn.outputStream.use { it.write(JSONObject().put("code", code).toString().toByteArray()) }
            when (val status = conn.responseCode) {
                200 -> (json(conn)?.opt("ingestToken") as? String)?.takeIf { it.isNotEmpty() }
                    ?.let { ClaimAnswer.Token(it) } ?: ClaimAnswer.NotDuomoGrid
                404 -> ClaimAnswer.Expired
                in REDIRECTS, 401, 403 -> ClaimAnswer.SignInPage
                // Too many tries, or a server or proxy in trouble: the same code may still work.
                429, in 500..599 -> ClaimAnswer.NoAnswer
                else -> if (status < 0) ClaimAnswer.NoAnswer else ClaimAnswer.NotDuomoGrid
            }
        }

    private fun <T> request(origin: String, path: String, noAnswer: T, ask: (HttpURLConnection) -> T): T {
        var conn: HttpURLConnection? = null
        return try {
            conn = connect(URL(origin + path))
            conn.instanceFollowRedirects = false
            conn.useCaches = false
            conn.connectTimeout = timeoutMillis
            conn.readTimeout = timeoutMillis
            conn.setRequestProperty("Accept", "application/json")
            ask(conn)
        } catch (e: Exception) {
            noAnswer
        } finally {
            conn?.disconnect()
        }
    }

    /** The `mode` of a session answer, or null when the body is not one. */
    private fun mode(conn: HttpURLConnection): String? = json(conn)?.opt("mode") as? String

    /** The answer as a JSON object, or null when it is none. Only its start is read. */
    private fun json(conn: HttpURLConnection): JSONObject? {
        val buffer = CharArray(MAX_BODY)
        var length = 0
        conn.inputStream.bufferedReader().use { reader ->
            while (length < buffer.size) {
                val n = reader.read(buffer, length, buffer.size - length)
                if (n < 0) break
                length += n
            }
        }
        return try {
            JSONObject(String(buffer, 0, length))
        } catch (e: Exception) {
            null
        }
    }

    companion object {
        private val REDIRECTS = 300..399
        private const val MAX_BODY = 4096

        /** A typed address as the origin to pair with. Without a scheme it is https; see [Origins.pairable]. */
        fun origin(input: String): String? {
            val typed = input.trim()
            return Origins.pairable(if ("://" in typed) typed else "https://$typed")
        }
    }
}
