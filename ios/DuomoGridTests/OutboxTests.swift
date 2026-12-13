import XCTest
@testable import DuomoShared

final class OutboxTests: XCTestCase {
    private var directory: URL!
    private var outbox: Outbox!
    private let sink = ServerSink(pairing: testPairing, session: StubServer.session())

    override func setUp() {
        StubServer.reset()
        directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        outbox = Outbox(directory: directory)
    }

    override func tearDown() {
        try? FileManager.default.removeItem(at: directory)
    }

    private func answer(_ status: Int, _ body: String = "{}") {
        StubServer.handler = { _, _ in (status, body) }
    }

    private var offline: (URLRequest, Data) throws -> (Int, String) {
        { _, _ in throw URLError(.notConnectedToInternet) }
    }

    func testNetworkFailureEnqueues() async {
        StubServer.handler = offline
        let result = await outbox.submit(listing(), through: sink)
        XCTAssertEqual(result, .retry(reason: "The server cannot be reached."))
        let pending = await outbox.pending()
        XCTAssertEqual(pending, [listing().body])
    }

    func testSuccessDropsTheEntry() async {
        StubServer.handler = offline
        _ = await outbox.submit(listing(), through: sink)
        answer(201, #"{"created":true}"#)
        let report = await outbox.flush(through: sink)
        XCTAssertEqual(report.sent, 1)
        let pending = await outbox.pending()
        XCTAssertTrue(pending.isEmpty)
    }

    func testASavedSubmitLeavesNothingBehind() async {
        answer(200, #"{"created":false}"#)
        let result = await outbox.submit(listing(), through: sink)
        XCTAssertEqual(result, .saved(created: false))
        let pending = await outbox.pending()
        XCTAssertTrue(pending.isEmpty)
    }

    func testServerErrorKeepsTheEntryAndEndsTheRun() async {
        answer(503)
        _ = await outbox.submit(listing(id: "1"), through: sink)
        _ = await outbox.submit(listing(id: "2"), through: sink)
        StubServer.requests = []
        let report = await outbox.flush(through: sink)
        XCTAssertEqual(report.waiting, 2)
        XCTAssertEqual(report.sent, 0)
        XCTAssertEqual(StubServer.requests.count, 1)
        let pending = await outbox.pending()
        XCTAssertEqual(pending.count, 2)
    }

    func testAnUnauthorisedSubmitIsNotQueuedOrRetried() async {
        answer(401)
        let result = await outbox.submit(listing(), through: sink)
        guard case .rejected(401, _) = result else { return XCTFail("\(result)") }
        _ = await outbox.flush(through: sink)
        XCTAssertEqual(StubServer.requests.count, 1)
        let pending = await outbox.pending()
        XCTAssertTrue(pending.isEmpty)
    }

    func testAFlushDropsAndReportsA4xxAndNeverResendsIt() async {
        for status in [400, 401, 422, 429] {
            StubServer.handler = offline
            _ = await outbox.submit(listing(title: "Flat \(status)"), through: sink)
            answer(status)
            let report = await outbox.flush(through: sink)
            XCTAssertEqual(report.rejected.map(\.title), ["Flat \(status)"])
            StubServer.requests = []
            _ = await outbox.flush(through: sink)
            XCTAssertTrue(StubServer.requests.isEmpty, "\(status) was sent again")
        }
    }

    func testANewerCaptureReplacesTheQueuedOne() async {
        StubServer.handler = offline
        _ = await outbox.submit(listing(price: 100), through: sink)
        _ = await outbox.submit(listing(price: 90), through: sink)
        let pending = await outbox.pending()
        XCTAssertEqual(pending, [listing(price: 90).body])
    }

    func testAnOlderQueuedCaptureIsNotSentAfterANewerSave() async {
        StubServer.handler = offline
        _ = await outbox.submit(listing(price: 100), through: sink)
        answer(200)
        _ = await outbox.submit(listing(price: 90), through: sink)
        StubServer.requests = []
        _ = await outbox.flush(through: sink)
        XCTAssertTrue(StubServer.requests.isEmpty)
    }

    func testTheFilesHoldNoTokenAndNoServer() async throws {
        StubServer.handler = offline
        _ = await outbox.submit(listing(), through: sink)
        let files = try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
        XCTAssertEqual(files.count, 1)
        let text = try String(contentsOf: files[0], encoding: .utf8)
        let stored = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any])
        XCTAssertEqual(Set(stored.keys), ["body", "queuedAt"])
        let body = try XCTUnwrap((stored["body"] as? String).flatMap { Data(base64Encoded: $0) })
        for secret in [testPairing.token, "duomo.example.test"] {
            XCTAssertFalse(text.contains(secret))
            XCTAssertFalse(String(decoding: body, as: UTF8.self).contains(secret))
        }
    }
}
