package dev.duomogrid.app

/**
 * "Try now" for the queued listing [body]: an ordinary outbox flush, keeping the answer for this listing. When the
 * listing is no longer queued because another flush sent it first, it is submitted again (the server upserts), so the
 * sheet gets its figures. [others] reports what else the flush did.
 */
data class RetryOutcome(val result: SaveResult, val others: Outbox.FlushReport)

fun Outbox.retryNow(body: String, pairing: Pairing, sink: ListingSink): RetryOutcome {
    val key = Outbox.Entry(body, 0).key
    var own: SaveResult? = null
    var stopped: SaveResult.Retry? = null
    val report = flush(
        pairing,
        object : ListingSink {
            override fun save(body: String): SaveResult = sink.save(body).also {
                if (Outbox.Entry(body, 0).key == key) own = it
                if (it is SaveResult.Retry) stopped = it
            }
        },
    )
    val title = Outbox.Entry(body, 0).title
    val others = report.copy(rejected = report.rejected.filterNot { own is SaveResult.Rejected && it.first == title })
    val result = own ?: when {
        !pairing.isSignedIn -> SaveResult.Rejected(401, PairingStore.NOT_SIGNED_IN)
        pending().any { it.key == key } -> stopped ?: SaveResult.Retry("The server cannot be reached.")
        else -> submit(body, sink)
    }
    return RetryOutcome(result, others)
}
