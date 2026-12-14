package dev.duomogrid.app

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import java.io.File

/** The paired server origin and its ingest token (empty while waiting for sign-in). */
data class Pairing(val server: String, val token: String) {
    val isSignedIn: Boolean get() = token.isNotBlank()
}

/**
 * The pairing, kept in `EncryptedSharedPreferences` under an Android Keystore master key. The token is never stored in
 * plain preferences, never logged and never put in a URL.
 */
class PairingStore internal constructor(private val prefs: SharedPreferences) {
    constructor(context: Context) : this(createPrefs(context))

    fun load(): Pairing? {
        val server = prefs.getString(SERVER, null) ?: return null
        if (server.isBlank()) return null
        val token = prefs.getString(TOKEN, "").orEmpty()
        return Pairing(server, token)
    }

    fun save(pairing: Pairing) {
        prefs.edit().putString(SERVER, pairing.server).putString(TOKEN, pairing.token).apply()
    }

    companion object {
        private const val FILE = "duomo.pairing"
        private const val SERVER = "server"
        private const val TOKEN = "token"

        const val NOT_SIGNED_IN =
            "DuomoGrid is not signed in yet. Open the DuomoGrid app, sign in, then share again."

        fun outboxFile(context: Context): File = File(context.filesDir, "outbox.json")

        private fun createPrefs(context: Context): SharedPreferences {
            val key = MasterKey.Builder(context.applicationContext)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()
            return EncryptedSharedPreferences.create(
                context.applicationContext,
                FILE,
                key,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
            )
        }
    }
}
