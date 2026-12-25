package dev.duomogrid.app

import org.json.JSONObject

/** What the share sheet shows from the server's answer to a save. A figure the server did not send stays null. */
data class ServerFigures(
    val id: String,
    val score: Int?,
    val verdict: String?,
    val monthlyTotalEur: Double?,
) {
    companion object {
        /** The listing in the answer to `POST /listings`, or null when the body does not carry one. */
        fun parse(text: String): ServerFigures? = try {
            val json = JSONObject(text)
            val id = json.opt("id") as? String
            val analysis = json.optJSONObject("analysis")
            if (id.isNullOrBlank()) {
                null
            } else {
                ServerFigures(
                    id = id,
                    score = analysis?.number("score")?.toInt(),
                    verdict = analysis?.takeUnless { it.isNull("verdict") }?.optString("verdict")?.ifBlank { null },
                    monthlyTotalEur = analysis?.number("monthlyTotal"),
                )
            }
        } catch (e: Exception) {
            null
        }

        private fun JSONObject.number(key: String): Double? =
            if (isNull(key)) null else optDouble(key).takeUnless { it.isNaN() }
    }
}
