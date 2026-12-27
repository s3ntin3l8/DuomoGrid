package dev.duomogrid.app

import org.json.JSONArray
import org.json.JSONObject

/** What one run of `duomoExtract(document, location.href)` in the share WebView gave back. */
sealed interface Extracted {
    /** A listing with data in it. Only this is ever posted; [listing] is `result.listing`, unchanged. */
    data class Ready(val listing: JSONObject) : Extracted {
        /** Blank when the exposé has none; the screen names it then. */
        val title: String get() = shownTitle(listing.optString("title"))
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

    /**
     * The portal says the listing is gone. [identity] is the body of `POST /listings/offline`, as JSON. Nothing of
     * the page is saved.
     */
    data class Gone(val identity: String, val reason: UiText) : Extracted

    /** Not saveable (yet): a refusal from `duomoExtract`, or a page without any listing data. */
    data class NotReady(val reason: UiText) : Extracted

    companion object {
        /** The fields a real exposé always has at least one of. A portal bot-check page has none. */
        val DATA_FIELDS = listOf("priceEur", "coldRentEur", "livingAreaM2", "plotAreaM2", "rooms")

        val NOT_LOADED = UiText(R.string.page_not_loaded)
        val UNREADABLE = UiText(R.string.page_unreadable)

        /** What `extract.js` sends as the title of an exposé that has none. */
        private const val NO_TITLE = "Listing"

        /** [title] as the screen shows it: blank when the exposé has none. The posted body keeps what was sent. */
        fun shownTitle(title: String): String = if (title == NO_TITLE) "" else title

        private const val SCRIPT_FAILED = "This page cannot be read."

        /**
         * The refusals `duomoExtract` can give for one page, which is English only, by the resource that says the same.
         * A reason that is not listed here is shown as it came.
         */
        val REASONS: Map<String, Int> = mapOf(
            SCRIPT_FAILED to R.string.page_unreadable,
            "The exposé has not loaded yet. Wait for the page, then try again." to R.string.page_not_loaded,
            "Open a single listing on ImmoScout24 or Immowelt, not a results page." to R.string.page_results_portal,
            "Open a single listing on ImmoScout24, Immowelt or baupilot.com, not a results page." to
                R.string.page_results_any,
            "Open a single building plot on baupilot.com. The browser extension can save all available plots of a " +
                "development area." to R.string.page_single_plot,
            "Open a development area page on baupilot.com." to R.string.page_area_only,
            "No plots found on this page." to R.string.page_no_plots,
            "The portal says this listing is no longer online." to R.string.page_gone,
        )

        private fun refusal(reason: String): UiText = when {
            reason.isBlank() -> UNREADABLE
            else -> REASONS[reason]?.let { UiText(it) } ?: UiText(R.string.page_other_reason, listOf(reason))
        }

        /** True when at least one of [DATA_FIELDS] is present and not null. */
        fun hasListingData(listing: JSONObject?): Boolean =
            listing != null && DATA_FIELDS.any { listing.has(it) && !listing.isNull(it) }

        /** Parse the JSON object `duomoExtract` returned. */
        fun fromResult(result: JSONObject): Extracted {
            if (result.optBoolean("offline", false)) {
                val identity = JSONObject()
                for (key in listOf("source", "externalId", "sourceUrl")) identity.put(key, result.opt(key))
                return Gone(identity.toString(), refusal(result.optString("reason")))
            }
            if (!result.optBoolean("ok", false)) {
                return NotReady(refusal(result.optString("reason")))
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
                "catch(e){return JSON.stringify({ok:false,reason:'$SCRIPT_FAILED'});}})()"

        /**
         * Parse what `WebView.evaluateJavascript` hands back for a script ending in `JSON.stringify(...)`: a JSON
         * string literal whose content is the JSON object.
         */
        fun fromEvaluation(raw: String?): Extracted {
            return try {
                val text = JSONArray("[${raw ?: "null"}]").getString(0)
                fromResult(JSONObject(text))
            } catch (e: Exception) {
                NotReady(UNREADABLE)
            }
        }
    }
}
