package dev.duomogrid.app

import android.content.Context
import android.util.TypedValue
import android.widget.Button
import java.text.NumberFormat
import java.util.Locale

internal fun Context.dp(value: Int): Int =
    TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics).toInt()

internal fun Context.button(label: String, action: () -> Unit): Button =
    Button(this).apply {
        text = label
        isAllCaps = false
        setOnClickListener { action() }
    }

/** The number format of the language the texts are in, which is English for any phone that is not German. */
internal fun Context.numberFormat(): NumberFormat =
    NumberFormat.getNumberInstance(Locale.forLanguageTag(getString(R.string.number_locale)))

/** `€289,000` in English, `289.000 €` in German. */
internal fun Context.euros(value: Double): String =
    getString(R.string.money, numberFormat().apply { maximumFractionDigits = 0 }.format(value))

/** A one-line summary of an outbox run, or null when there is nothing to say. */
internal fun Outbox.FlushReport.summary(context: Context): String? {
    val parts = mutableListOf<String>()
    if (sent > 0) parts += context.resources.getQuantityString(R.plurals.outbox_sent, sent, sent)
    if (waiting > 0) parts += context.resources.getQuantityString(R.plurals.outbox_waiting, waiting, waiting)
    for ((title, rejected) in rejected) {
        val name = title.ifBlank { context.getString(R.string.listing_untitled) }
        parts += context.getString(R.string.outbox_not_saved, name, rejected.message.resolve(context))
    }
    return parts.joinToString("\n").ifEmpty { null }
}
