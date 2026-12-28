package dev.duomogrid.app

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class SheetStateTest {
    @get:Rule val folder = TemporaryFolder()

    private val listing = JSONObject()
        .put("source", "immobilienscout24")
        .put("externalId", "1")
        .put("title", "Flat")
        .put("listingKind", "sale")
        .put("priceEur", 289000)
        .put("livingAreaM2", 78)
        .put("rooms", 3)
        .put(
            "images",
            JSONArray()
                .put(JSONObject().put("kind", "floorplan").put("url", "https://img.example/plan.jpg"))
                .put(JSONObject().put("kind", "photo").put("url", "https://img.example/1.jpg")),
        )
    private val card = ListingCard.from(Extracted.Ready(listing))

    private fun saved(answer: String) =
        SheetState.forResult(ServerSink.classify(201, answer), card, 0) as SheetState.Saved

    @Test
    fun `the card reads the captured listing`() {
        assertEquals(
            ListingCard("Flat", ListingCard.Kind.BUY, 289000.0, 78.0, 3.0, "https://img.example/1.jpg"),
            card,
        )
    }

    @Test
    fun `a plot shows its plot area and a rental its cold rent`() {
        val plot = JSONObject().put("propertyType", "land").put("plotAreaM2", 512).put("priceEur", JSONObject.NULL)
        val plotCard = ListingCard.from(Extracted.Ready(plot))
        assertEquals(ListingCard.Kind.PLOT, plotCard.kind)
        assertEquals(512.0, plotCard.areaM2!!, 0.0)
        assertNull(plotCard.priceEur)
        assertNull(plotCard.rooms)
        val rent = ListingCard.from(Extracted.Ready(JSONObject().put("listingKind", "rent").put("coldRentEur", 900)))
        assertEquals(ListingCard.Kind.RENT, rent.kind)
        assertEquals(900.0, rent.priceEur!!, 0.0)
    }

    @Test
    fun `saved with analysis figures`() {
        val state = saved("""{"created":true,"id":"a-1","analysis":{"score":72,"verdict":"worth a look","monthlyTotal":1623}}""")
        assertEquals(SheetState.Saved(card, true, ServerFigures("a-1", 72, "worth a look", 1623.0)), state)
    }

    @Test
    fun `saved without analysis figures keeps them unknown`() {
        val state = saved("""{"created":false,"id":"a-1","analysis":{"score":null,"monthlyTotal":null}}""")
        assertEquals(SheetState.Saved(card, false, ServerFigures("a-1", null, null, null)), state)
        assertNull(state.limitDeltaEur)
        assertNull(saved("""{"created":true}""").figures)
        assertNull(saved("not json").figures)
    }

    @Test
    fun `queued carries the reason and how many wait`() {
        val state = SheetState.forResult(SaveResult.Retry(said("The server answered 502.")), card, 2)
        assertEquals(SheetState.Queued(card, said("The server answered 502."), 2), state)
    }

    @Test
    fun `a page that is not a listing is unreadable`() {
        val session = CaptureSession(clock = { 0L })
        val result = Extracted.fromResult(JSONObject().put("ok", false).put("reason", "Open a single listing."))
        val next = session.onResult(session.load, result, true)
        assertEquals(SheetState.Unreadable(UiText(R.string.page_other_reason, listOf("Open a single listing."))), SheetState.forNext(next))
    }

    @Test
    fun `giving up is unreadable and a retry keeps working`() {
        assertEquals(SheetState.Unreadable(said("No price.")), SheetState.forNext(CaptureSession.Next.GaveUp(said("No price."))))
        assertEquals(SheetState.Working(), SheetState.forNext(CaptureSession.Next.RetryIn(1000, said("Loading."))))
        assertNull(SheetState.forNext(CaptureSession.Next.Ignore))
    }

    @Test
    fun `an empty token blocks the share and never queues`() {
        val pairing = Pairing("https://duo.example", "")
        assertEquals(SheetState.Blocked(SheetState.Why.NOT_SIGNED_IN), SheetState.forPairing(pairing))
        assertEquals(SheetState.Blocked(SheetState.Why.NOT_PAIRED), SheetState.forPairing(null))
        assertNull(SheetState.forPairing(Pairing("https://duo.example", "t")))
        val outbox = Outbox(File(folder.root, "outbox.json"))
        val result = outbox.submit(listing.toString(), ServerSink(pairing.server, { pairing.token }))
        assertTrue(SheetState.forResult(result, card, outbox.pending().size) is SheetState.NotSaved)
        assertTrue(outbox.pending().isEmpty())
        assertNull(fetchBudget(pairing))
    }

    @Test
    fun `the limit is checked with the owner's share when there is one`() {
        val house = ServerFigures.parse("""{"id":"a-1","analysis":{"monthlyTotal":6167,"monthlyOwnShareEur":0}}""")!!
        assertEquals(6167.0, house.monthlyTotalEur!!, 0.0)
        assertEquals(2200.0, SheetState.limitDelta(2200.0, house.budgetMonthlyEur)!!, 0.0)
        for (share in listOf("", ""","monthlyOwnShareEur":null""")) {
            val other = ServerFigures.parse("""{"id":"a-1","analysis":{"monthlyTotal":6167$share}}""")!!
            assertEquals(-3967.0, SheetState.limitDelta(2200.0, other.budgetMonthlyEur)!!, 0.0)
        }
    }

    @Test
    fun `the distance to the limit needs both figures and a budget`() {
        assertEquals(27.0, SheetState.limitDelta(1650.0, 1623.0)!!, 0.0)
        assertEquals(-50.0, SheetState.limitDelta(1500.0, 1550.0)!!, 0.0)
        assertNull(SheetState.limitDelta(null, 1623.0))
        assertNull(SheetState.limitDelta(0.0, 1623.0))
        assertNull(SheetState.limitDelta(1650.0, null))
        assertEquals(1650.0, parseBudget("""{"assumptions":{"monthlyBudgetEur":1650}}""")!!, 0.0)
        assertNull(parseBudget("""{"assumptions":{"monthlyBudgetEur":null}}"""))
        assertNull(parseBudget("<html>"))
    }

    private val signedIn = Pairing("https://duo.example", "t")

    private fun sink(answer: (String) -> SaveResult) = object : ListingSink {
        override fun save(body: String) = answer(body)
    }

    private fun queued(vararg ids: String): Outbox {
        val outbox = Outbox(File(folder.root, "outbox.json"))
        ids.forEach { outbox.enqueue(body(it)) }
        return outbox
    }

    private fun body(id: String) = """{"source":"s","externalId":"$id","title":"$id"}"""

    @Test
    fun `try now answers for this listing and reports the others`() {
        val outbox = queued("a", "b")
        val outcome = outbox.retryNow(body("b"), signedIn, sink { SaveResult.Saved(true) })
        assertEquals(SaveResult.Saved(true), outcome.result)
        assertEquals(1, outcome.others.sent)
        assertTrue(outbox.pending().isEmpty())
    }

    @Test
    fun `try now does not silence another rejected listing with the same title`() {
        val outbox = Outbox(File(folder.root, "outbox.json"))
        val other = """{"source":"s","externalId":"a","title":"Flat"}"""
        val own = """{"source":"s","externalId":"b","title":"Flat"}"""
        outbox.enqueue(other)
        outbox.enqueue(own)
        val refused = SaveResult.Rejected(400, said("no"))
        val outcome = outbox.retryNow(own, signedIn, sink { refused })
        assertEquals(refused, outcome.result)
        assertEquals(listOf("Flat" to refused), outcome.others.rejected)
    }

    @Test
    fun `try now stays queued when an earlier listing cannot be sent`() {
        val outbox = queued("a", "b")
        val outcome = outbox.retryNow(body("b"), signedIn, sink { SaveResult.Retry(said("down")) })
        assertEquals(SaveResult.Retry(said("down")), outcome.result)
        assertEquals(2, outbox.pending().size)
    }

    @Test
    fun `try now keeps the queue without a token`() {
        val outbox = queued("a")
        val outcome = outbox.retryNow(body("a"), Pairing("https://duo.example", ""), sink { SaveResult.Saved(true) })
        assertTrue(outcome.result is SaveResult.Rejected)
        assertEquals(1, outbox.pending().size)
    }

    @Test
    fun `the desk link takes only a plain id`() {
        assertEquals("https://duo.example/#/listing/a-1", DeskLink.url("https://duo.example", "a-1"))
        assertEquals("https://duo.example/", DeskLink.url("https://duo.example", null))
        assertEquals("https://duo.example/", DeskLink.url("https://duo.example", "a/../b"))
    }
}
