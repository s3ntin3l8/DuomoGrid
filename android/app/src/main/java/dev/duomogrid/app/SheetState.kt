package dev.duomogrid.app

/** The captured listing as the share sheet draws it, read from what `extract.js` returned. */
data class ListingCard(
    val title: String,
    val kind: Kind,
    /** The asking price, or the cold rent for a rental. */
    val priceEur: Double?,
    /** The plot area for a building plot, the living area otherwise. */
    val areaM2: Double?,
    val rooms: Double?,
    val photoUrl: String?,
) {
    enum class Kind { BUY, RENT, PLOT }

    companion object {
        fun from(ready: Extracted.Ready): ListingCard {
            val listing = ready.listing
            val plot = listing.optString("propertyType") == "land"
            fun number(key: String): Double? =
                if (listing.isNull(key)) null else listing.optDouble(key).takeUnless { it.isNaN() }
            val images = listing.optJSONArray("images")
            val photo = (0 until (images?.length() ?: 0))
                .mapNotNull { images?.optJSONObject(it) }
                .firstOrNull { it.optString("kind") == "photo" }
                ?.optString("url")
            return ListingCard(
                title = ready.title,
                kind = when {
                    ready.isRent -> Kind.RENT
                    plot -> Kind.PLOT
                    else -> Kind.BUY
                },
                priceEur = ready.priceEur,
                areaM2 = number(if (plot) "plotAreaM2" else "livingAreaM2"),
                rooms = number("rooms"),
                photoUrl = photo?.takeIf { it.startsWith("https://") },
            )
        }
    }
}

/** What the sheet over the share screen shows. */
sealed interface SheetState {
    /** The page is loading or being read, or (with [saving]) the listing is on its way to the server. */
    data class Working(val saving: Boolean = false) : SheetState

    /** The portal says the listing is gone, and the server is being told. */
    data object Reporting : SheetState

    /** The server has the report. */
    data class Reported(val reason: UiText) : SheetState

    /** The report failed with [message]. Nothing is queued. */
    data class NotReported(val reason: UiText, val message: UiText) : SheetState

    data class Saved(
        val card: ListingCard,
        /** False when the server already had this listing. */
        val created: Boolean,
        /** Null when the server's answer carried no listing. */
        val figures: ServerFigures?,
        /** The monthly budget minus the monthly cost, negative when over. Null when either is unknown. */
        val limitDeltaEur: Double? = null,
    ) : SheetState

    data class Queued(val card: ListingCard, val reason: UiText, val waiting: Int) : SheetState

    /** A development-area page: its available plots, waiting for the press. */
    data class Area(val title: String, val available: Int, val skipped: Int) : SheetState

    data class SavingPlots(val title: String, val current: Int, val total: Int) : SheetState

    /** The one summary after the plots were sent. */
    data class PlotsDone(val title: String, val report: Outbox.RunReport) : SheetState

    /** The page could not be read as a single listing. [reason] comes from `extract.js`. */
    data class Unreadable(val reason: UiText) : SheetState

    /** The server refused the listing. */
    data class NotSaved(val message: UiText) : SheetState

    /** Nothing can be read or saved on this screen as it stands. */
    data class Blocked(val why: Why) : SheetState

    enum class Why { NOT_A_SHARE, NOT_PAIRED, NOT_SIGNED_IN, NO_LINK }

    companion object {
        /** The state that stops a share before anything loads, sends or queues, or null when [pairing] can save. */
        fun forPairing(pairing: Pairing?): Blocked? = when {
            pairing == null -> Blocked(Why.NOT_PAIRED)
            !pairing.isSignedIn -> Blocked(Why.NOT_SIGNED_IN)
            else -> null
        }

        /** What the sheet shows after a step of the capture loop, or null when the step leaves the sheet to others. */
        fun forNext(next: CaptureSession.Next): SheetState? = when (next) {
            is CaptureSession.Next.RetryIn -> Working()
            is CaptureSession.Next.Report -> Reporting
            is CaptureSession.Next.Offer -> Area(next.area.title, next.area.listings.size, next.area.skipped)
            is CaptureSession.Next.GaveUp -> Unreadable(next.reason)
            is CaptureSession.Next.Refused -> Unreadable(next.reason)
            is CaptureSession.Next.Save, CaptureSession.Next.Ignore -> null
        }

        /** [waiting] is the number of listings in the outbox after the save. */
        fun forResult(result: SaveResult, card: ListingCard, waiting: Int): SheetState = when (result) {
            is SaveResult.Saved -> Saved(card, result.created, result.figures)
            is SaveResult.Retry -> Queued(card, result.reason, waiting)
            is SaveResult.Rejected -> NotSaved(result.message)
        }

        /** What the sheet shows after the report of a gone listing. */
        fun forReport(result: SaveResult, reason: UiText): SheetState = when (result) {
            is SaveResult.Saved -> Reported(reason)
            is SaveResult.Retry -> NotReported(reason, result.reason)
            is SaveResult.Rejected -> NotReported(reason, result.message)
        }

        /** How far [monthlyTotalEur] is under the budget. The server has no limit when the budget is unset or 0. */
        fun limitDelta(budgetEur: Double?, monthlyTotalEur: Double?): Double? =
            if (budgetEur == null || budgetEur <= 0 || monthlyTotalEur == null) null else budgetEur - monthlyTotalEur
    }
}
