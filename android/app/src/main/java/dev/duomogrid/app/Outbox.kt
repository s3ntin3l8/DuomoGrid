package dev.duomogrid.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList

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

        /** Blank when the body has none; the screen names it then. */
        val title: String
            get() = try {
                Extracted.shownTitle(JSONObject(body).optString("title"))
            } catch (e: Exception) {
                ""
            }
    }

    data class FlushReport(
        val sent: Int,
        val waiting: Int,
        val rejected: List<Pair<String, SaveResult.Rejected>>,
    )

    /** What a run over several bodies did. The first four and [notSent] add up to the number of bodies. */
    data class RunReport(
        val saved: Int = 0,
        val updated: Int = 0,
        val waiting: Int = 0,
        val refused: Int = 0,
        /** The bodies a 401 kept from being saved. They are not queued. */
        val notSent: Int = 0,
        /** True when the run ended early because the screen was left; the rest is part of [waiting]. */
        val left: Boolean = false,
    )

    private val watchers = CopyOnWriteArrayList<() -> Unit>()

    @Synchronized
    fun pending(): List<Entry> = read()

    /**
     * How many wait, without the lock that a running send holds. [write] replaces the file in one step, so this sees
     * it before or after a change.
     */
    fun count(): Int = read().size

    /** Calls [changed] after every change, on the thread that made it. Returns how to stop. */
    fun watch(changed: () -> Unit): () -> Unit {
        watchers.add(changed)
        return { watchers.remove(changed) }
    }

    /**
     * Send [bodies] one after another through [sink]. All of them are queued before the first request, so none is
     * lost when the run is cut short or the process dies; each answer then takes its entry out again, except a
     * [SaveResult.Retry]. Once [leaving] is true nothing more is sent. A 401 ends the run and takes the unsent bodies
     * out, since a rejected token is never queued; if the screen was left while that request was in flight, only the
     * rejected body is taken out and the ones never sent stay queued, as nobody may see why they are gone. [progress] gets the number of the body about to be sent, from 1.
     * The lock is held for the whole run, so no flush sends the same bodies alongside it.
     */
    @Synchronized
    fun submitAll(
        bodies: List<String>,
        sink: ListingSink,
        leaving: () -> Boolean = { false },
        progress: (Int) -> Unit = {},
    ): RunReport {
        val before = read().associateBy { it.key }
        val queued = bodies.map { Entry(it, System.currentTimeMillis()) }
        val keys = queued.mapTo(mutableSetOf()) { it.key }
        write(read().filter { it.key !in keys } + queued)

        // Take this run's entry out again. After a rejection an older queued capture stays, as with [submit].
        fun drop(entries: List<Entry>, restore: Boolean) {
            val dropped = entries.mapTo(mutableSetOf()) { it.key }
            val older = if (restore) entries.mapNotNull { before[it.key] } else emptyList()
            write(read().filter { it.key !in dropped } + older)
        }

        var report = RunReport()
        for ((index, entry) in queued.withIndex()) {
            if (leaving()) return report.copy(waiting = report.waiting + queued.size - index, left = true)
            progress(index + 1)
            val result = sink.save(entry.body)
            report = when (result) {
                is SaveResult.Saved -> {
                    drop(listOf(entry), restore = false)
                    if (result.created) report.copy(saved = report.saved + 1) else report.copy(updated = report.updated + 1)
                }
                is SaveResult.Retry -> report.copy(waiting = report.waiting + 1)
                is SaveResult.Rejected -> {
                    if (result.status == 401) {
                        if (leaving()) {
                            drop(listOf(entry), restore = true)
                            val unsent = queued.size - index - 1
                            return report.copy(waiting = report.waiting + unsent, notSent = 1, left = true)
                        }
                        drop(queued.drop(index), restore = true)
                        return report.copy(notSent = queued.size - index)
                    }
                    drop(listOf(entry), restore = true)
                    report.copy(refused = report.refused + 1)
                }
            }
        }
        return report
    }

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
        store(entries)
        watchers.forEach { it() }
    }

    private fun store(entries: List<Entry>) {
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
