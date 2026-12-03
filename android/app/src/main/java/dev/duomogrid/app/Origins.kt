package dev.duomogrid.app

import java.net.URI

/** Web origins (scheme, host, port). The token is only ever handed to the paired server's origin. */
object Origins {
    /** `scheme://host[:port]`, lower case, the port left out when it is the scheme's default. Null if not http(s). */
    fun of(url: String?): String? {
        if (url.isNullOrBlank()) return null
        val uri = try {
            URI(url.trim())
        } catch (e: Exception) {
            return null
        }
        val scheme = uri.scheme?.lowercase() ?: return null
        if (scheme != "http" && scheme != "https") return null
        val host = uri.host?.lowercase()?.takeIf { it.isNotEmpty() } ?: return null
        val default = if (scheme == "https") 443 else 80
        val port = if (uri.port == -1) default else uri.port
        return if (port == default) "$scheme://$host" else "$scheme://$host:$port"
    }

    fun same(a: String?, b: String?): Boolean {
        val left = of(a) ?: return false
        return left == of(b)
    }

    /**
     * The server URL a user typed, as the origin to pair with, or null when it cannot be paired. The desk calls the
     * API at absolute paths (`/listings`), so the server must sit at the root of its origin: no path, query,
     * fragment or credentials. It must be https, except for a server on this device or the emulator's host.
     */
    fun pairable(input: String?): String? {
        val raw = input?.trim()?.trimEnd('/') ?: return null
        val uri = try {
            URI(raw)
        } catch (e: Exception) {
            return null
        }
        if (uri.rawUserInfo != null || uri.rawQuery != null || uri.rawFragment != null) return null
        if (!uri.rawPath.isNullOrEmpty()) return null
        val origin = of(raw) ?: return null
        if (origin.startsWith("https://")) return origin
        val host = uri.host?.lowercase()
        return if (host in LOCAL_HOSTS) origin else null
    }

    private val LOCAL_HOSTS = setOf("localhost", "127.0.0.1", "10.0.2.2")
}
