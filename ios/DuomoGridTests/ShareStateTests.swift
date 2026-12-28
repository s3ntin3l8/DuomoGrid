import SwiftUI
import UniformTypeIdentifiers
import XCTest
@testable import DuomoShared

/// From a sink result, or a pairing, to what the sheet shows.
final class ShareStateTests: XCTestCase {
    private func card(_ json: String = #"{"title":"Flat","priceEur":289000}"#) -> ListingCard {
        ListingCard(listing: Listing(body: Data(json.utf8))!)
    }

    func testSavedWithAnalysisFigures() {
        let body = #"{"created":true,"id":"a1","analysis":{"score":72,"verdict":"Worth a look","monthlyTotal":1623}}"#
        let result = ServerSink.classify(status: 201, body: Data(body.utf8))
        let figures = ServerFigures(id: "a1", score: 72, verdict: "Worth a look", monthlyTotalEur: 1623)
        let state = ShareState.forResult(result, card: card(), waiting: 0)
        XCTAssertEqual(state, .saved(card(), created: true, figures: figures, limitDeltaEur: nil))
        XCTAssertEqual(state.heading, "Saved to your shortlist")

        let shown = ShareFigures(card: card(), figures: figures, limitDeltaEur: 27)
        XCTAssertEqual(shown?.score, "72")
        XCTAssertEqual(shown?.verdict, "Worth a look")
        XCTAssertEqual(shown?.month, "1.623 €")
        XCTAssertEqual(shown?.limit, "27 € under")
        XCTAssertEqual(ShareFigures(card: card(), figures: figures, limitDeltaEur: -5)?.limit, "5 € over")
    }

    func testSavedWithoutAnalysisFigures() {
        let result = ServerSink.classify(status: 200, body: Data(#"{"created":false}"#.utf8))
        let state = ShareState.forResult(result, card: card(), waiting: 0)
        XCTAssertEqual(state, .saved(card(), created: false, figures: nil, limitDeltaEur: nil))
        XCTAssertEqual(state.heading, "Updated on your shortlist")
        XCTAssertNil(ShareFigures(card: card(), figures: nil, limitDeltaEur: nil))

        // An id without any figure still opens the listing, but shows no columns.
        let bare = ServerFigures(json: ["id": "a1", "analysis": ["score": NSNull(), "monthlyTotal": NSNull()]])
        XCTAssertEqual(bare, ServerFigures(id: "a1"))
        XCTAssertNil(ShareFigures(card: card(), figures: bare, limitDeltaEur: nil))
    }

    func testTheServersVerdictsAreShownAndAnUnknownOneAsItCame() {
        for verdict in ["workable", "worth a look", "mixed", "careful", "new word"] {
            let figures = ServerFigures(id: "a1", score: 60, verdict: verdict)
            XCTAssertEqual(ShareFigures(card: card(), figures: figures, limitDeltaEur: nil)?.verdict, verdict)
        }
    }

    func testRentalsAndPlotsAreNotScored() {
        let figures = ServerFigures(id: "a1", score: 50, verdict: "x", monthlyTotalEur: 900)
        for json in [#"{"listingKind":"rent","coldRentEur":700}"#, #"{"propertyType":"land"}"#] {
            let shown = ShareFigures(card: card(json), figures: figures, limitDeltaEur: nil)
            XCTAssertEqual(shown?.score, "Not scored")
            XCTAssertNil(shown?.verdict)
            XCTAssertNil(shown?.limit)
        }
    }

    func testQueued() {
        let state = ShareState.forResult(.retry(reason: "The server cannot be reached."), card: card(), waiting: 2)
        XCTAssertEqual(state, .queued(card(), reason: "The server cannot be reached.", waiting: 2))
        XCTAssertEqual(state.heading, "Kept on this phone")
        XCTAssertEqual(state.waitingText, "2 listings are waiting on this phone.")
        XCTAssertTrue(state.message?.hasPrefix("The server cannot be reached. It is sent when the server answers") == true)
    }

    func testRefusedAndNotStored() {
        let refused = ShareState.forResult(.rejected(status: 401, message: "No."), card: card(), waiting: 0)
        XCTAssertEqual(refused, .notSaved(card(), message: "No."))
        let lost = ShareState.forResult(.notStored(reason: "Offline."), card: card(), waiting: 0)
        XCTAssertEqual(lost.heading, "Not saved")
        XCTAssertTrue(lost.message?.contains("could not be stored") == true)
    }

    func testUnreadable() {
        let state = ShareState.unreadable(reason: "Open one home, not the list.")
        XCTAssertEqual(state.heading, "Could not read this page")
        XCTAssertEqual(state.message, "This page could not be read as a single listing.\nOpen one home, not the list.")
    }

    func testNoPairingAndNoToken() {
        XCTAssertEqual(ShareState.forPairing(nil), .blocked(.notPaired))
        XCTAssertEqual(ShareState.forPairing(Pairing(server: "https://a.test", token: "")), .blocked(.notSignedIn))
        XCTAssertNil(ShareState.forPairing(testPairing))
    }

    func testThereIsNoLimitWithoutABudgetOrACost() {
        XCTAssertEqual(ShareState.limitDelta(budgetEur: 1650, monthlyEur: 1623), 27)
        XCTAssertNil(ShareState.limitDelta(budgetEur: 0, monthlyEur: 1623))
        XCTAssertNil(ShareState.limitDelta(budgetEur: nil, monthlyEur: 1623))
        XCTAssertNil(ShareState.limitDelta(budgetEur: 1650, monthlyEur: nil))
    }

    func testTheLimitIsCheckedWithTheOwnersShareWhenThereIsOne() {
        let house = ServerFigures(json: ["id": "a1", "analysis": ["monthlyTotal": 6167, "monthlyOwnShareEur": 0]])
        XCTAssertEqual(house?.monthlyTotalEur, 6167)
        XCTAssertEqual(ShareState.limitDelta(budgetEur: 2200, monthlyEur: house?.budgetMonthlyEur), 2200)

        for analysis: [String: Any] in [["monthlyTotal": 6167], ["monthlyTotal": 6167, "monthlyOwnShareEur": NSNull()]] {
            let other = ServerFigures(json: ["id": "a1", "analysis": analysis])
            XCTAssertEqual(ShareState.limitDelta(budgetEur: 2200, monthlyEur: other?.budgetMonthlyEur), -3967)
        }
    }

    func testTheCardReadsTheFactsAndTheFirstHttpsPhoto() {
        let full = card("""
        {"title":"Flat","priceEur":289000,"livingAreaM2":78,"rooms":3,"images":[\
        {"url":"https://a.test/plan.png","kind":"floorplan"},{"url":"http://a.test/1.jpg","kind":"photo"},\
        {"url":"https://a.test/2.jpg","kind":"photo"}]}
        """)
        XCTAssertEqual(full.facts, "Buy · 289.000 € · 78 m² · 3 rooms")
        XCTAssertEqual(full.photoURL, URL(string: "https://a.test/2.jpg"))
        let bare = card(#"{"listingKind":"rent","rooms":null}"#)
        XCTAssertEqual(bare.facts, "Rent · price on request")
    }

    func testOnlyAPlainIdBecomesALink() {
        let url = DeskLink.appURL(listingId: "3f2b-9_a")
        XCTAssertEqual(url?.absoluteString, "duomogrid://listing/3f2b-9_a")
        XCTAssertEqual(url.flatMap(DeskLink.listingId(from:)), "3f2b-9_a")
        XCTAssertEqual(
            DeskLink.deskURL(server: "https://a.test", listingId: "x1")?.absoluteString,
            "https://a.test/#/listing/x1"
        )
        for bad in ["duomogrid://listing/a/b", "duomogrid://listing/a%22b", "duomogrid://other/a", "https://listing/a"] {
            XCTAssertNil(DeskLink.listingId(from: URL(string: bad)!), bad)
        }
        XCTAssertNil(DeskLink.appURL(listingId: "a b"))
    }

    func testEveryColourHasADarkVariant() {
        let names = ["sheet", "sunk", "ink", "muted", "good", "warn", "bad", "line", "line-strong", "line-soft",
                     "on-solid", "track", "warn-soft"]
        for name in names {
            guard let color = UIColor(named: name, in: Theme.bundle, compatibleWith: nil) else {
                XCTFail(name)
                continue
            }
            let resolve = { (style: UIUserInterfaceStyle) in
                color.resolvedColor(with: UITraitCollection(userInterfaceStyle: style)).cgColor
            }
            XCTAssertNotEqual(resolve(.light), resolve(.dark), name)
        }
    }
}

/// The share screen's press on Try now and the figures it reads after a save.
@MainActor
final class ShareFlowTests: XCTestCase {
    private var directory: URL!
    private var outbox: Outbox!
    private let store = KeychainStore(service: "dev.duomogrid.tests.shareflow", accessGroup: AppGroup.identifier)

    override func setUp() {
        StubServer.reset()
        directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        outbox = Outbox(directory: directory)
    }

    override func tearDown() {
        store.delete()
        try? FileManager.default.removeItem(at: directory)
    }

    private func wait(until done: () -> Bool) async throws {
        for _ in 0..<200 where !done() { try await Task.sleep(for: .milliseconds(20)) }
    }

    func testQueuedThenTryNowSavesAndReadsTheLimit() async throws {
        try store.save(testPairing)
        var online = false
        StubServer.handler = { request, _ in
            guard online else { throw URLError(.notConnectedToInternet) }
            if request.url?.path == "/assumptions" { return (200, #"{"assumptions":{"monthlyBudgetEur":1650}}"#) }
            return (201, #"{"created":true,"id":"a1","analysis":{"score":72,"monthlyTotal":1623}}"#)
        }
        var opened: [URL] = []
        var closed = false
        let model = ShareModel(
            keychain: store,
            outbox: outbox,
            sinkFactory: { ServerSink(pairing: $0, session: StubServer.session()) },
            fetchSession: StubServer.session(),
            openApp: { url, done in
                opened.append(url)
                done(true)
            },
            completeRequest: { closed = true }
        )
        let result = #"{"ok":true,"listing":{"externalId":"1","title":"Flat","sourceUrl":"https://www.a.test/x/1"}}"#
        model.start([NSItemProvider(
            item: [NSExtensionJavaScriptPreprocessingResultsKey: ["result": result]] as NSDictionary,
            typeIdentifier: UTType.propertyList.identifier
        )])
        try await wait { model.state.waitingText != nil }
        XCTAssertEqual(model.state.waitingText, "1 listing is waiting on this phone.")
        XCTAssertEqual(model.address, "a.test/x/1")

        online = true
        await model.tryNow()
        try await wait {
            if case .saved(_, _, _, .some) = model.state { return true }
            return false
        }
        guard case .saved(_, true, let figures?, let delta) = model.state else { return XCTFail("\(model.state)") }
        XCTAssertEqual(delta, 27)
        let pending = await outbox.pending()
        XCTAssertTrue(pending.isEmpty)

        model.openListing(figures.id)
        XCTAssertEqual(opened, [URL(string: "duomogrid://listing/a1")!])
        XCTAssertTrue(closed)
    }
}
