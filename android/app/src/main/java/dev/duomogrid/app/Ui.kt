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

/** English number format, as the desk's default: `€289,000`. */
internal fun euros(value: Double): String {
    val format = NumberFormat.getNumberInstance(Locale.UK).apply { maximumFractionDigits = 0 }
    return "€" + format.format(value)
}

/** A one-line summary of an outbox run, or null when there is nothing to say. */
internal fun Outbox.FlushReport.summary(): String? {
    val parts = mutableListOf<String>()
    if (sent > 0) parts += "Sent $sent saved listing${if (sent == 1) "" else "s"} from the outbox."
    if (waiting > 0) parts += "$waiting listing${if (waiting == 1) "" else "s"} still waiting to be sent."
    for ((title, rejected) in rejected) parts += "Not saved: $title. ${rejected.message}"
    return parts.joinToString("\n").ifEmpty { null }
}
