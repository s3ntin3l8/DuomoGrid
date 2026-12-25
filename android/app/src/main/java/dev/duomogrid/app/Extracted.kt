package dev.duomogrid.app

import org.json.JSONArray
import org.json.JSONObject

/** What one run of `duomoExtract(document, location.href)` in the share WebView gave back. */
sealed interface Extracted {
    /** A listing with data in it. Only this is ever posted; [listing] is `result.listing`, unchanged. */
    data class Ready(val listing: JSONObject) : Extracted {
        val title: String get() = listing.optString("title").ifBlank { "Listing" }
        val isRent: Boolean get() = listing.optString("listingKind") == "rent"

        /** The asking price, or the cold rent for a rental. Null when the exposé has none. */
        val priceEur: Double?
            get() {
                val key = if (isRent) "coldRentEur" else "priceEur"
                return if (listing.isNull(key)) null else listing.optDouble(key).takeUnless { it.isNaN() }
            }
    }

    /**
     * The available plots of a development-area page, each in the form of a [Ready.listing]. Saved only on a press.
     * [skipped] counts the plots that are reserved, sold or otherwise unavailable.
     */
    data class Area(val title: String, val listings: List<JSONObject>, val skipped: Int) : Extracted

    /** Not saveable (yet): a refusal from `duomoExtract`, or a page without any listing data. */
    data class NotReady(val reason: String) : Extracted

    companion object {
        /** The fields a real exposé always has at least one of. A portal bot-check page has none. */
        val DATA_FIELDS = listOf("priceEur", "coldRentEur", "livingAreaM2", "plotAreaM2", "rooms")

        const val NOT_LOADED = "The exposé has not loaded yet. Wait for the page, then try again."

        /** True when at least one of [DATA_FIELDS] is present and not null. */
        fun hasListingData(listing: JSONObject?): Boolean =
            listing != null && DATA_FIELDS.any { listing.has(it) && !listing.isNull(it) }

        /** Parse the JSON object `duomoExtract` returned. */
        fun fromResult(result: JSONObject): Extracted {
            if (!result.optBoolean("ok", false)) {
                return NotReady(result.optString("reason").ifBlank { "This page cannot be read." })
            }
            val plots = result.optJSONArray("listings")
            if (plots != null) {
                // As the extension's popup: every available plot is posted, the server refuses what it cannot use.
                return Area(
                    title = result.optString("title"),
                    listings = (0 until plots.length()).mapNotNull(plots::optJSONObject),
                    skipped = result.optInt("skipped"),
                )
            }
            val listing = result.optJSONObject("listing")
            // Never post a page whose price, rent, area, plot and rooms are all null, even if extract.js said ok.
            return if (hasListingData(listing)) Ready(listing!!) else NotReady(NOT_LOADED)
        }

        /**
         * A baupilot.com development-area page (`/<town>/<area>`). A copy of `isAreaPage` in `extension/area.js`.
         */
        const val AREA_PAGE = "^https://(www\\.)?baupilot\\.com/[^/?#]+/[^/?#]+/?([?#]|$)"

        /**
         * The script the share WebView evaluates: the unchanged `extract.js`, then `duomoExtractArea` on an
         * [AREA_PAGE] and `duomoExtract` anywhere else, as a JSON string. A script error reads as a refusal, never
         * as a listing.
         */
        fun script(extractSource: String): String =
            "(function(){try{\n$extractSource\n;" +
                "var read=new RegExp(${JSONObject.quote(AREA_PAGE)}).test(location.href)?duomoExtractArea:duomoExtract;" +
                "return JSON.stringify(read(document, location.href));}" +
                "catch(e){return JSON.stringify({ok:false,reason:'This page cannot be read.'});}})()"

        /**
         * Parse what `WebView.evaluateJavascript` hands back for a script ending in `JSON.stringify(...)`: a JSON
         * string literal whose content is the JSON object.
         */
        fun fromEvaluation(raw: String?): Extracted {
            return try {
                val text = JSONArray("[${raw ?: "null"}]").getString(0)
                fromResult(JSONObject(text))
            } catch (e: Exception) {
                NotReady("This page cannot be read.")
            }
        }
    }
}
