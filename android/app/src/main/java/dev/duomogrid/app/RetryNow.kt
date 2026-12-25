package dev.duomogrid.app

/**
 * "Try now" for the queued listing [body]: an ordinary outbox flush, keeping the answer for this listing. When the
 * listing is no longer queued because another flush sent it first, it is submitted again (the server upserts), so the
 * sheet gets its figures. [others] reports what the flush did to the other listings, not to this one.
 */
data class RetryOutcome(val result: SaveResult, val others: Outbox.FlushReport)

fun Outbox.retryNow(body: String, pairing: Pairing, sink: ListingSink): RetryOutcome {
    val key = Outbox.Entry(body, 0).key
    var own: SaveResult? = null
    var stopped: SaveResult.Retry? = null
    val rejected = mutableListOf<Pair<String, SaveResult.Rejected>>()
    val report = flush(
        pairing,
        object : ListingSink {
            override fun save(body: String): SaveResult = sink.save(body).also {
                val entry = Outbox.Entry(body, 0)
                if (entry.key == key) own = it else if (it is SaveResult.Rejected) rejected += entry.title to it
                if (it is SaveResult.Retry) stopped = it
            }
        },
    )
    val others = report.copy(sent = report.sent - (if (own is SaveResult.Saved) 1 else 0), rejected = rejected)
    val result = own ?: when {
        !pairing.isSignedIn -> SaveResult.Rejected(401, UiText(R.string.share_not_signed_in))
        pending().any { it.key == key } -> stopped ?: SaveResult.Retry(UiText(R.string.save_unreachable))
        else -> submit(body, sink)
    }
    return RetryOutcome(result, others)
}
