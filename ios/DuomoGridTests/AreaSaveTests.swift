import UniformTypeIdentifiers
import XCTest
@testable import DuomoShared

/// Saving the plots of a development area: `Outbox.submitAll` and the share screen's press.
final class AreaSaveTests: XCTestCase {
    private var directory: URL!
    private var outbox: Outbox!
    private let sink = ServerSink(pairing: testPairing, session: StubServer.session())
    private let plots = ["1", "2", "3"].map { listing(id: $0) }

    override func setUp() {
        StubServer.reset()
        directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        outbox = Outbox(directory: directory)
    }

    override func tearDown() {
        try? FileManager.default.removeItem(at: directory)
    }

    /// Answers the requests in order; nil is a network error.
    private func answer(_ answers: [(Int, String)?]) {
        var rest = answers
        StubServer.handler = { _, _ in
            guard let next = rest.removeFirst() else { throw URLError(.notConnectedToInternet) }
            return next
        }
    }

    func testAMixedRunIsCountedAndOnlyTheNetworkErrorWaits() async {
        answer([(201, #"{"created":true}"#), (422, "{}"), nil])
        let report = await outbox.submitAll(plots, through: sink)
        XCTAssertEqual(report.saved, 1)
        XCTAssertEqual(report.updated, 0)
        XCTAssertEqual(report.refused, 1)
        XCTAssertEqual(report.waiting, 1)
        XCTAssertEqual(StubServer.requests.map(\.body), plots.map(\.body))
        let pending = await outbox.pending()
        XCTAssertEqual(pending, [plots[2].body])
    }

    func testEveryPlotIsQueuedBeforeTheFirstRequestAndLeavesOnItsAnswer() async {
        var queued: [Int] = []
        StubServer.handler = { [directory] _, _ in
            queued.append(try FileManager.default.contentsOfDirectory(atPath: directory!.path).count)
            return (200, #"{"created":false}"#)
        }
        let report = await outbox.submitAll(plots, through: sink)
        XCTAssertEqual(report.updated, 3)
        XCTAssertEqual(queued, [3, 2, 1])
        let pending = await outbox.pending()
        XCTAssertTrue(pending.isEmpty)
    }

    func testAnInterruptedRunLeavesTheUnsentPlotsInTheOutbox() async {
        StubServer.handler = { _, _ in (201, #"{"created":true}"#) }
        let report = await outbox.submitAll(plots, through: sink, leaving: { !StubServer.requests.isEmpty })
        XCTAssertEqual(report.saved, 1)
        XCTAssertEqual(report.waiting, 2)
        XCTAssertEqual(StubServer.requests.count, 1)
        let pending = await Outbox(directory: directory).pending()
        XCTAssertEqual(pending, [plots[1].body, plots[2].body])
    }

    func testARefusedTokenEndsTheRunAndQueuesNothing() async {
        answer([(401, "{}")])
        let report = await outbox.submitAll(plots, through: sink)
        XCTAssertEqual(report.notSent, 3)
        XCTAssertEqual(StubServer.requests.count, 1)
        let pending = await outbox.pending()
        XCTAssertTrue(pending.isEmpty)
    }

    func testARefusedTokenAfterTheSheetWasLeftKeepsThePlotsNeverSent() async {
        answer([(401, "{}")])
        let report = await outbox.submitAll(plots, through: sink, leaving: { !StubServer.requests.isEmpty })
        XCTAssertEqual(report.notSent, 1)
        XCTAssertEqual(report.waiting, 2)
        XCTAssertEqual(StubServer.requests.count, 1)
        let pending = await outbox.pending()
        XCTAssertEqual(pending, [plots[1].body, plots[2].body])
    }

    func testARejectionKeepsTheOlderQueuedCapture() async {
        answer([nil, (422, "{}")])
        _ = await outbox.submit(listing(id: "1", price: 90), through: sink)
        _ = await outbox.submitAll([plots[0]], through: sink)
        let pending = await outbox.pending()
        XCTAssertEqual(pending, [listing(id: "1", price: 90).body])
    }

    func testWithoutAContainerAFailedPlotIsNotPromisedForLater() async {
        answer([nil])
        let report = await Outbox(directory: nil).submitAll([plots[0]], through: sink)
        XCTAssertEqual(report.waiting, 0)
        XCTAssertEqual(report.notStored, 1)
    }

    @MainActor
    func testTheSheetSavesNothingBeforeThePressThenSumsUp() async throws {
        let store = KeychainStore(service: "dev.duomogrid.tests.areasave", accessGroup: AppGroup.identifier)
        try store.save(testPairing)
        defer { store.delete() }
        StubServer.handler = { _, _ in (201, #"{"created":true}"#) }
        let model = ShareModel(
            keychain: store,
            outbox: outbox,
            sinkFactory: { ServerSink(pairing: $0, session: StubServer.session()) },
            completeRequest: {}
        )
        let result = #"{"ok":true,"title":"Am Hang","skipped":1,"listings":[{"externalId":"1"},{"externalId":"2"}]}"#
        let provider = NSItemProvider(
            item: [NSExtensionJavaScriptPreprocessingResultsKey: ["result": result]] as NSDictionary,
            typeIdentifier: UTType.propertyList.identifier
        )
        model.start([provider])
        for _ in 0..<100 where model.areaOffer == nil { try await Task.sleep(for: .milliseconds(20)) }

        XCTAssertEqual(model.state.heading, "Am Hang")
        XCTAssertEqual(model.state.message, "2 plots are available.\n1 reserved, sold or otherwise unavailable.")
        XCTAssertTrue(StubServer.requests.isEmpty)
        let pending = await outbox.pending()
        XCTAssertTrue(pending.isEmpty)

        await model.savePlots()
        XCTAssertNil(model.areaOffer)
        XCTAssertEqual(model.state.heading, "Am Hang")
        XCTAssertEqual(model.state.message, "2 saved, 0 updated, 0 waiting, 0 refused.")
        XCTAssertEqual(StubServer.requests.count, 2)
    }
}
