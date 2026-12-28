package dev.duomogrid.app

/**
 * Whether the bar with "Connection" is above the desk. The desk's Settings lead to the connection too, so the bar is
 * only there when they may be out of reach. Times are milliseconds of one monotonic clock.
 */
data class DeskBar(
    /** False for a WebView without a message listener: the desk can then not ask for another connection. */
    val hasListener: Boolean,
    /** The notice about a token that was not handed out is shown. */
    val notice: Boolean = false,
    /** The page is of another origin than the paired one, such as the sign-in. */
    private val elsewhere: Boolean = false,
    /** [DeskMessage.READY] or [DeskMessage.GATE], as the page last said. */
    private val said: DeskMessage? = null,
    private val startedAt: Long = 0,
    private val loadedAt: Long? = null,
) {
    /** A new page is on its way, so nothing the last one said counts. */
    fun started(paired: Boolean, now: Long) = copy(elsewhere = !paired, said = null, startedAt = now, loadedAt = null)

    /** The page that is shown, which after a redirect is not the one that was started. */
    fun shown(paired: Boolean) = copy(elsewhere = !paired)

    /** Also reported for a jump within a page, so only the first time counts. */
    fun finished(paired: Boolean, now: Long) = copy(elsewhere = !paired, loadedAt = loadedAt ?: now)

    /** A message from the paired origin. */
    fun said(message: DeskMessage) =
        if (message == DeskMessage.CHANGE_CONNECTION) this else copy(elsewhere = false, said = message)

    fun visible(now: Long): Boolean =
        !hasListener || notice || elsewhere || said == DeskMessage.GATE || (said == null && now >= deadline())

    /** How long until time alone shows the bar, or null when it will not. */
    fun dueIn(now: Long): Long? = if (said != null || visible(now)) null else deadline() - now

    /** A loaded page that stays silent is an older server's. One that never finishes loading gets longer. */
    private fun deadline(): Long = loadedAt?.let { it + SILENT_MS } ?: (startedAt + LOADING_MS)

    companion object {
        const val SILENT_MS = 5_000L
        const val LOADING_MS = 15_000L
    }
}
