package dev.duomogrid.app

import android.content.Context

/**
 * A text for the screen, named by its string resource, so that the classes without a [Context] stay testable on the
 * JVM and the phone's language is applied where it is shown. [detail] is the server's own words, never translated.
 */
data class UiText(val id: Int, val args: List<Any> = emptyList(), val detail: String = "") {
    fun resolve(context: Context): String {
        val text = if (args.isEmpty()) context.getString(id) else context.getString(id, *args.toTypedArray())
        return if (detail.isEmpty()) text else "$text $detail"
    }
}
