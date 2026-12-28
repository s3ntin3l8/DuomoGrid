package dev.duomogrid.app

import java.net.URI
import java.net.URLDecoder

/**
 * What the desk's "Connect a phone" QR code holds: `duomogrid://pair?server=<origin>[&code=<one-time code>]`.
 * Only the scanner in the app reads it; the manifest has no intent filter for the scheme.
 */
class PairLink(val server: String, val code: String?) {
    /** The code is as good as the token for five minutes, so it stays out of anything that prints this. */
    override fun toString() = "PairLink($server)"

    companion object {
        private val CODE = Regex("""[A-Za-z0-9_-]{43}""")

        /** Null for anything that is not such a link, including one with a parameter twice or one not known here. */
        fun parse(text: String): PairLink? {
            val uri = try {
                URI(text)
            } catch (e: Exception) {
                return null
            }
            if (uri.scheme != "duomogrid" || uri.rawAuthority != "pair") return null
            if (!uri.rawPath.isNullOrEmpty() || uri.rawFragment != null) return null
            val values = mutableMapOf<String, String>()
            for (part in uri.rawQuery?.split("&") ?: return null) {
                val name = part.substringBefore("=")
                if ("=" !in part || name !in setOf("server", "code") || name in values) return null
                values[name] = try {
                    URLDecoder.decode(part.substringAfter("="), "UTF-8")
                } catch (e: IllegalArgumentException) {
                    return null
                }
            }
            val server = Origins.pairable(values["server"]) ?: return null
            val code = values["code"]
            if (code != null && !CODE.matches(code)) return null
            return PairLink(server, code)
        }
    }
}
