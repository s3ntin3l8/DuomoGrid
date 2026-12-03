package dev.duomogrid.app

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import java.io.File

/** The paired server origin and its ingest token. */
data class Pairing(val server: String, val token: String)

/**
 * The pairing, kept in `EncryptedSharedPreferences` under an Android Keystore master key. The token is never stored in
 * plain preferences, never logged and never put in a URL.
 */
class PairingStore(context: Context) {
    private val prefs: SharedPreferences = run {
        val key = MasterKey.Builder(context.applicationContext)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context.applicationContext,
            FILE,
            key,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    }

    fun load(): Pairing? {
        val server = prefs.getString(SERVER, null) ?: return null
        val token = prefs.getString(TOKEN, null) ?: return null
        if (server.isBlank() || token.isBlank()) return null
        return Pairing(server, token)
    }

    fun save(pairing: Pairing) {
        prefs.edit().putString(SERVER, pairing.server).putString(TOKEN, pairing.token).apply()
    }

    fun clear() {
        prefs.edit().clear().apply()
    }

    companion object {
        private const val FILE = "duomo.pairing"
        private const val SERVER = "server"
        private const val TOKEN = "token"

        fun outboxFile(context: Context): File = File(context.filesDir, "outbox.json")
    }
}
