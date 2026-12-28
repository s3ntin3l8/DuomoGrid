package dev.duomogrid.app

import org.json.JSONObject

/** What the share sheet shows from the server's answer to a save. A figure the server did not send stays null. */
data class ServerFigures(
    val id: String,
    val score: Int?,
    val verdict: String?,
    val monthlyTotalEur: Double?,
    /** The owner's share of a multi-family house with rents. Null for every other listing. */
    val monthlyOwnShareEur: Double? = null,
) {
    /** The figure the budget is checked against, as the server does. */
    val budgetMonthlyEur: Double? get() = monthlyOwnShareEur ?: monthlyTotalEur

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
                    monthlyOwnShareEur = analysis?.number("monthlyOwnShareEur"),
                )
            }
        } catch (e: Exception) {
            null
        }

        private fun JSONObject.number(key: String): Double? =
            if (isNull(key)) null else optDouble(key).takeUnless { it.isNaN() }
    }
}
