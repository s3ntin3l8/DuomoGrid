package dev.duomogrid.app

/**
 * The capture state of one shared URL in the share WebView.
 *
 * `onPageFinished` fires two or three times per load (and again after a bot check reloads the page). Only the first
 * call for a navigation starts the loop, and only while no loop is running, so there is never more than one loop.
 * The loop evaluates `extract.js`, and only its result schedules the next evaluation, one second later, until the
 * page yields listing data or 20 s have passed. The manual Capture button evaluates once, and never while another
 * evaluation is in flight. Once a result is handed out for saving or offered, nothing else is, unless that save was
 * rejected.
 */
class CaptureSession(
    private val clock: () -> Long,
    private val windowMillis: Long = 20_000,
) {
    sealed interface Next {
        /** Post this listing. */
        data class Save(val ready: Extracted.Ready) : Next

        /** Ask whether to save this area's plots. Nothing is posted before the press. */
        data class Offer(val area: Extracted.Area) : Next

        /** Tell the server that this listing is gone. */
        data class Report(val gone: Extracted.Gone) : Next

        /** Evaluate again in [delayMillis]. */
        data class RetryIn(val delayMillis: Long, val reason: UiText) : Next

        /** The 20 s are up without listing data. Offer Capture. */
        data class GaveUp(val reason: UiText) : Next

        /** A manual Capture found nothing to save. */
        data class Refused(val reason: UiText) : Next

        /** A stale or redundant result. Do nothing. */
        data object Ignore : Next
    }

    /** Bumped for every new shared URL; results from an earlier load are ignored. */
    var load = 0
        private set

    private var navigation = 0
    private var loopNavigation = -1
    private var looping = false
    private var deadline = 0L
    private var evaluating = false
    private var saving = false

    val isLooping: Boolean get() = looping

    /** A new shared URL is about to load. */
    fun reset() {
        load++
        navigation = 0
        loopNavigation = -1
        looping = false
        evaluating = false
        saving = false
    }

    /** A main-frame navigation started. */
    fun onPageStarted() {
        navigation++
    }

    /** True when this call starts the loop; the caller then runs [beginEvaluation] and evaluates. */
    fun onPageFinished(): Boolean {
        if (saving || looping || loopNavigation == navigation) return false
        looping = true
        loopNavigation = navigation
        deadline = clock() + windowMillis
        return true
    }

    /** True when an evaluation may start now; false while another is in flight or the listing is saved. */
    fun beginEvaluation(): Boolean {
        if (evaluating || saving) return false
        evaluating = true
        return true
    }

    /** What to do with an evaluation's result. [forLoad] is the [load] the evaluation started under. */
    fun onResult(forLoad: Int, result: Extracted, manual: Boolean): Next {
        if (forLoad != load) return Next.Ignore
        evaluating = false
        if (saving) return Next.Ignore
        val reason = when (result) {
            is Extracted.NotReady -> result.reason
            else -> {
                saving = true
                looping = false
                return when (result) {
                    is Extracted.Ready -> Next.Save(result)
                    is Extracted.Area -> Next.Offer(result)
                    is Extracted.Gone -> Next.Report(result)
                    is Extracted.NotReady -> Next.Ignore
                }
            }
        }
        if (manual) return Next.Refused(reason)
        if (!looping) return Next.Ignore
        if (clock() < deadline) return Next.RetryIn(1_000, reason)
        looping = false
        return Next.GaveUp(reason)
    }

    /**
     * A loop tick could not start because a manual evaluation was in flight: wait another second, within the window.
     */
    fun onTickSkipped(): Next {
        if (!looping || saving) return Next.Ignore
        if (clock() < deadline) return Next.RetryIn(1_000, Extracted.NOT_LOADED)
        looping = false
        return Next.GaveUp(Extracted.NOT_LOADED)
    }

    /** The save was rejected (401, 400, ...), or a report failed. Capture may run again. */
    fun onSaveRejected() {
        saving = false
    }
}
