package dev.duomogrid.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Listings whose save failed with [SaveResult.Retry] (offline, a timeout, a 5xx), kept in app storage and sent again
 * on the next launch or share. The file holds listing bodies only: no server URL and no token, which are read from
 * the pairing at send time. A rejected save (401, 400, other 4xx) is never queued and never retried.
 *
 * One entry per (source, externalId): a newer capture of the same exposé replaces the older one.
 */
class Outbox(private val file: File) {

    data class Entry(val body: String, val queuedAt: Long) {
        val key: String
            get() = try {
                val json = JSONObject(body)
                // Android's optString reads a JSON null as "null", so check for it first.
                val id = if (json.isNull("externalId")) "" else json.optString("externalId")
                if (id.isBlank()) body else "${json.optString("source")}:$id"
            } catch (e: Exception) {
                body
            }

        val title: String
            get() = try {
                JSONObject(body).optString("title").ifBlank { "Listing" }
            } catch (e: Exception) {
                "Listing"
            }
    }

    data class FlushReport(
        val sent: Int,
        val waiting: Int,
        val rejected: List<Pair<String, SaveResult.Rejected>>,
    )

    @Synchronized
    fun pending(): List<Entry> = read()

    @Synchronized
    fun enqueue(body: String, now: Long = System.currentTimeMillis()) {
        val entry = Entry(body, now)
        val kept = read().filter { it.key != entry.key }
        write(kept + entry)
    }

    /**
     * Save [body] through [sink]. A [SaveResult.Retry] leaves it in the outbox. A [SaveResult.Saved] also drops an
     * older queued capture of the same exposé, so a later flush never sends that older body over the newer save.
     */
    @Synchronized
    fun submit(body: String, sink: ListingSink): SaveResult {
        val result = sink.save(body)
        when (result) {
            is SaveResult.Retry -> enqueue(body)
            is SaveResult.Saved -> {
                val key = Entry(body, 0).key
                val entries = read()
                val kept = entries.filter { it.key != key }
                if (kept.size != entries.size) write(kept)
            }
            is SaveResult.Rejected -> Unit
        }
        return result
    }

    /** Skips the flush and keeps all queued entries while the pairing has no token yet. */
    @Synchronized
    fun flush(pairing: Pairing, sink: ListingSink): FlushReport {
        if (!pairing.isSignedIn) return FlushReport(0, read().size, emptyList())
        return flush(sink)
    }

    /**
     * Send everything waiting. A 2xx drops the entry, a rejection drops it and reports it, a retryable failure keeps
     * it. The first retryable failure stops the run (the server is unreachable or failing; the rest would only wait
     * for their own timeouts) and keeps every entry not yet sent.
     */
    @Synchronized
    fun flush(sink: ListingSink): FlushReport {
        val entries = read()
        if (entries.isEmpty()) return FlushReport(0, 0, emptyList())
        val keep = mutableListOf<Entry>()
        val rejected = mutableListOf<Pair<String, SaveResult.Rejected>>()
        var sent = 0
        var stopped = false
        for (entry in entries) {
            if (stopped) {
                keep += entry
                continue
            }
            when (val result = sink.save(entry.body)) {
                is SaveResult.Saved -> sent++
                is SaveResult.Rejected -> rejected += entry.title to result
                is SaveResult.Retry -> {
                    keep += entry
                    stopped = true
                }
            }
        }
        write(keep)
        return FlushReport(sent, keep.size, rejected)
    }

    private fun read(): List<Entry> {
        if (!file.exists()) return emptyList()
        return try {
            val array = JSONArray(file.readText(Charsets.UTF_8))
            (0 until array.length()).mapNotNull { i ->
                val item = array.optJSONObject(i) ?: return@mapNotNull null
                val body = item.optString("body")
                if (body.isBlank()) null else Entry(body, item.optLong("queuedAt"))
            }
        } catch (e: Exception) {
            emptyList()
        }
    }

    private fun write(entries: List<Entry>) {
        if (entries.isEmpty()) {
            file.delete()
            return
        }
        val array = JSONArray()
        for (entry in entries) array.put(JSONObject().put("body", entry.body).put("queuedAt", entry.queuedAt))
        file.parentFile?.mkdirs()
        val tmp = File(file.path + ".tmp")
        tmp.writeText(array.toString(), Charsets.UTF_8)
        if (!tmp.renameTo(file)) {
            file.writeText(array.toString(), Charsets.UTF_8)
            tmp.delete()
        }
    }

    companion object {
        private val instances = mutableMapOf<String, Outbox>()

        /** One instance per file, so the host and the share activity never write the file at the same time. */
        @Synchronized
        fun at(file: File): Outbox = instances.getOrPut(file.absolutePath) { Outbox(file) }
    }
}
