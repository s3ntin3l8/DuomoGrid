package dev.duomogrid.app

import android.app.Activity
import android.graphics.Bitmap
import android.view.View
import android.widget.Button
import android.widget.ImageView
import android.widget.TextView
import java.math.BigDecimal

/** Draws a [SheetState] into `activity_share.xml`. */
class ShareSheet(private val activity: Activity) {
    private fun <T : View> view(id: Int): T = activity.findViewById(id)

    private val heading: TextView = view(R.id.heading)
    private val progress: View = view(R.id.progress)
    private val card: View = view(R.id.card)
    private val thumbnail: ImageView = view(R.id.thumbnail)
    private val title: TextView = view(R.id.title)
    private val facts: TextView = view(R.id.facts)
    private val figures: View = view(R.id.figures)
    private val message: TextView = view(R.id.message)
    private val waiting: TextView = view(R.id.waiting)

    val open: Button = view(R.id.open)
    val tryNow: Button = view(R.id.try_now)
    val savePlots: Button = view(R.id.save_plots)
    val readAgain: Button = view(R.id.read_again)
    val back: Button = view(R.id.back)

    init {
        // The rounded corners of the placeholder's background clip the photo too.
        thumbnail.clipToOutline = true
    }

    fun setThumbnail(bitmap: Bitmap?) = thumbnail.setImageBitmap(bitmap)

    fun render(state: SheetState) {
        listOf(progress, card, figures, message, waiting, open, tryNow, savePlots, readAgain, back)
            .forEach { it.visibility = View.GONE }
        message.background = null
        message.setPadding(0, 0, 0, 0)
        tryNow.isEnabled = true
        when (state) {
            is SheetState.Working -> {
                setHeading(if (state.saving) R.string.share_saving else R.string.share_reading)
                show(progress)
                // The page may need a hand (a cookie banner, a slider) before the loop can read it.
                if (!state.saving) say(activity.getString(R.string.share_reading_hint))
            }
            SheetState.Reporting -> {
                setHeading(R.string.share_reporting)
                show(progress)
            }
            is SheetState.Reported -> {
                setHeading(R.string.share_reported)
                say(lines(state.reason.resolve(activity), activity.getString(R.string.share_reported_text)))
                show(back)
            }
            is SheetState.NotReported -> {
                setHeading(R.string.share_not_reported)
                say(
                    lines(
                        state.reason.resolve(activity),
                        state.message.resolve(activity),
                        activity.getString(R.string.share_report_again),
                    ),
                )
                show(back)
                show(readAgain)
            }
            is SheetState.Saved -> {
                setHeading(if (state.created) R.string.share_saved else R.string.share_updated)
                showCard(state.card)
                showFigures(state)
                if (state.figures != null) show(open)
                show(back)
            }
            is SheetState.Queued -> {
                setHeading(R.string.share_queued)
                showCard(state.card)
                say(activity.getString(R.string.share_queued_text, state.reason.resolve(activity)))
                message.setBackgroundResource(R.drawable.share_warn)
                val pad = activity.resources.getDimensionPixelSize(R.dimen.space_3)
                message.setPadding(pad, pad, pad, pad)
                show(tryNow)
                show(back)
                waiting.text = activity.resources.getQuantityString(R.plurals.share_waiting, state.waiting, state.waiting)
                show(waiting)
            }
            is SheetState.Area -> {
                setHeading(state.title)
                if (state.available == 0) {
                    say(lines(activity.getString(R.string.share_plots_none), skipped(state.skipped)))
                    show(back)
                } else {
                    val found = plural(R.plurals.share_plots_available, state.available)
                    say(lines(found, skipped(state.skipped)))
                    savePlots.text = plural(R.plurals.share_plots_save, state.available)
                    show(savePlots)
                }
            }
            is SheetState.SavingPlots -> {
                setHeading(state.title)
                show(progress)
                say(activity.getString(R.string.share_plots_saving, state.current, state.total))
            }
            is SheetState.PlotsDone -> {
                setHeading(state.title)
                val report = state.report
                say(
                    lines(
                        activity.getString(
                            R.string.share_plots_summary,
                            report.saved,
                            report.updated,
                            report.waiting,
                            report.refused,
                        ),
                        activity.getString(R.string.share_plots_waiting_text).takeIf { report.waiting > 0 },
                        plural(R.plurals.share_plots_not_sent, report.notSent).takeIf { report.notSent > 0 },
                    ),
                )
                show(back)
            }
            is SheetState.Unreadable -> {
                setHeading(R.string.share_unreadable)
                say(activity.getString(R.string.share_unreadable_text) + "\n" + state.reason.resolve(activity))
                show(back)
                show(readAgain)
            }
            is SheetState.NotSaved -> {
                setHeading(R.string.share_not_saved)
                say(state.message.resolve(activity))
                show(back)
                show(readAgain)
            }
            is SheetState.Blocked -> {
                setHeading(R.string.share_not_saved)
                say(
                    activity.getString(
                        when (state.why) {
                            SheetState.Why.NOT_A_SHARE -> R.string.share_not_a_share
                            SheetState.Why.NOT_PAIRED -> R.string.share_not_paired
                            SheetState.Why.NOT_SIGNED_IN -> R.string.share_not_signed_in
                            SheetState.Why.NO_LINK -> R.string.share_no_link
                        },
                    ),
                )
                show(back)
            }
        }
    }

    private fun show(view: View) {
        view.visibility = View.VISIBLE
    }

    private fun setHeading(id: Int) = setHeading(activity.getString(id))

    /** A development area's name is published text and can be empty. */
    private fun setHeading(name: String) {
        val text = name.ifBlank { activity.getString(R.string.share_plots_area) }
        // Setting the same text again would make a screen reader announce it on every second of the loop.
        if (heading.text.toString() != text) heading.text = text
    }

    private fun say(text: String) {
        message.text = text
        show(message)
    }

    private fun plural(id: Int, count: Int): String = activity.resources.getQuantityString(id, count, count)

    private fun skipped(count: Int): String? =
        if (count > 0) plural(R.plurals.share_plots_skipped, count) else null

    private fun lines(vararg text: String?): String = listOfNotNull(*text).joinToString("\n")

    private fun showCard(listing: ListingCard) {
        title.text = listing.title.ifBlank { activity.getString(R.string.listing_untitled) }
        facts.text = facts(listing)
        show(card)
    }

    private fun facts(listing: ListingCard): String {
        val kind = when (listing.kind) {
            ListingCard.Kind.BUY -> R.string.share_kind_buy
            ListingCard.Kind.RENT -> R.string.share_kind_rent
            ListingCard.Kind.PLOT -> R.string.share_kind_plot
        }
        val price = listing.priceEur?.let {
            if (listing.kind == ListingCard.Kind.RENT) activity.getString(R.string.share_cold_rent, activity.euros(it)) else activity.euros(it)
        } ?: activity.getString(R.string.share_price_on_request)
        return listOfNotNull(
            activity.getString(kind),
            price,
            listing.areaM2?.let { activity.getString(R.string.share_area, plain(it)) },
            listing.rooms?.let {
                activity.resources.getQuantityString(R.plurals.share_rooms, if (it == 1.0) 1 else 2, plain(it))
            },
        ).joinToString(" · ")
    }

    private fun showFigures(state: SheetState.Saved) {
        val server = state.figures ?: return
        // docs/design/DESIGN.md shows rentals and plots as not scored.
        val unscored = state.card.kind != ListingCard.Kind.BUY
        val score = server.score.takeUnless { unscored }
        column(R.id.score_column, R.id.score, score?.toString() ?: activity.getString(R.string.share_not_scored).takeIf { unscored })
        view<TextView>(R.id.verdict).apply {
            text = server.verdict?.let(::verdict)
            visibility = if (score != null && server.verdict != null) View.VISIBLE else View.GONE
        }
        column(R.id.month_column, R.id.month, server.monthlyTotalEur?.let(activity::euros))
        val delta = state.limitDeltaEur
        column(
            R.id.limit_column,
            R.id.limit,
            delta?.let { activity.getString(if (it < 0) R.string.share_over else R.string.share_under, activity.euros(Math.abs(it))) },
        )
        if (delta != null) {
            view<TextView>(R.id.limit).setTextColor(activity.getColor(if (delta < 0) R.color.bad else R.color.good))
        }
        if (score != null || unscored || server.monthlyTotalEur != null) show(figures)
    }

    /** An unknown figure keeps its place empty, so the columns do not move when the limit arrives later. */
    private fun column(column: Int, value: Int, text: String?) {
        view<TextView>(value).text = text
        view<View>(column).visibility = if (text == null) View.INVISIBLE else View.VISIBLE
    }

    /** The server's verdict words are fixed (`analyze.ts`); one this app does not know is shown as it came. */
    private fun verdict(words: String): String = VERDICTS[words]?.let { activity.getString(it) } ?: words

    /** Every digit as published, without grouping, with the language's decimal mark. */
    private fun plain(value: Double): String = activity.numberFormat().apply {
        isGroupingUsed = false
        maximumFractionDigits = 340
    }.format(BigDecimal.valueOf(value))

    companion object {
        val VERDICTS: Map<String, Int> = mapOf(
            "workable" to R.string.share_verdict_workable,
            "worth a look" to R.string.share_verdict_worth_a_look,
            "mixed" to R.string.share_verdict_mixed,
            "careful" to R.string.share_verdict_careful,
        )
    }
}
