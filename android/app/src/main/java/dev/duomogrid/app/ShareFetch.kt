package dev.duomogrid.app

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL

/*
 * The two extras of the saved sheet. Both are best effort: any failure leaves the sheet without the figure or photo.
 */

/** The monthly budget from `GET /assumptions`, or null. Nothing is requested without a token. */
fun fetchBudget(pairing: Pairing): Double? {
    if (!pairing.isSignedIn) return null
    return try {
        val conn = URL(pairing.server.trimEnd('/') + "/assumptions").openConnection() as HttpURLConnection
        try {
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 5_000
            conn.readTimeout = 10_000
            conn.setRequestProperty("Accept", "application/json")
            conn.setRequestProperty("Authorization", "Bearer ${pairing.token}")
            if (conn.responseCode != 200) null else parseBudget(conn.inputStream.bufferedReader().use { it.readText() })
        } finally {
            conn.disconnect()
        }
    } catch (e: Exception) {
        null
    }
}

fun parseBudget(text: String): Double? = try {
    val assumptions = JSONObject(text).getJSONObject("assumptions")
    if (assumptions.isNull("monthlyBudgetEur")) null
    else assumptions.optDouble("monthlyBudgetEur").takeUnless { it.isNaN() }
} catch (e: Exception) {
    null
}

private const val MAX_PHOTO_BYTES = 5 * 1024 * 1024

/** The listing's first photo from the portal's image host, scaled down to about [sizePx]. Sends no token. */
fun fetchThumbnail(url: String, sizePx: Int): Bitmap? = try {
    val conn = URL(url).openConnection() as HttpURLConnection
    try {
        conn.connectTimeout = 5_000
        conn.readTimeout = 10_000
        if (conn.responseCode != 200) {
            null
        } else {
            val bytes = ByteArrayOutputStream()
            conn.inputStream.use { input ->
                val buffer = ByteArray(16 * 1024)
                while (bytes.size() <= MAX_PHOTO_BYTES) {
                    val read = input.read(buffer)
                    if (read < 0) break
                    bytes.write(buffer, 0, read)
                }
            }
            if (bytes.size() > MAX_PHOTO_BYTES) null else decode(bytes.toByteArray(), sizePx)
        }
    } finally {
        conn.disconnect()
    }
} catch (e: Exception) {
    null
}

private fun decode(bytes: ByteArray, sizePx: Int): Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    var sample = 1
    while (minOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= sizePx) sample *= 2
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
}
