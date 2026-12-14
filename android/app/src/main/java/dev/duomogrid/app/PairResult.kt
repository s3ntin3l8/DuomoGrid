package dev.duomogrid.app

import org.json.JSONObject

/** Result of fetching the ingest token from `/auth/pair` inside the desk page. */
sealed interface PairResult {
    data class Token(val value: String) : PairResult
    data class Failed(val status: Int?) : PairResult

    companion object {
        fun parse(json: String): PairResult {
            val obj = try {
                JSONObject(json)
            } catch (e: Exception) {
                return Failed(null)
            }
            val status = (obj.opt("status") as? Number)?.toInt()
            if (!obj.optBoolean("ok", false)) return Failed(status)
            val token = if (obj.isNull("ingestToken")) "" else obj.optString("ingestToken").trim()
            return if (token.isEmpty()) Failed(status) else Token(token)
        }
    }
}
