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

    func testCountsAndReportsItsChanges() async {
        let changed = expectation(forNotification: Outbox.didChange, object: outbox)
        changed.assertForOverFulfill = false
        StubServer.handler = offline
        _ = await outbox.submit(listing(), through: sink)
        let waiting = await outbox.count()
        XCTAssertEqual(waiting, 1)
        await fulfillment(of: [changed], timeout: 1)

        let removed = expectation(forNotification: Outbox.didChange, object: outbox)
        answer(200)
        _ = await outbox.flush(through: sink)
        let left = await outbox.count()
        XCTAssertEqual(left, 0)
        await fulfillment(of: [removed], timeout: 1)
    }

    func testNetworkFailureEnqueues() async {
        StubServer.handler = offline
        let result = await outbox.submit(listing(), through: sink)
        XCTAssertEqual(result, .retry(reason: "The server cannot be reached."))
        let pending = await outbox.pending()
        XCTAssertEqual(pending, [listing().body])
    }

    func testAnUnwritableOutboxDoesNotPromiseAResend() async throws {
        // A file where the directory should be, so nothing can be written under it.
        try Data().write(to: directory)
        StubServer.handler = offline
        let result = await outbox.submit(listing(), through: sink)
        XCTAssertEqual(result, .notStored(reason: "The server cannot be reached."))
    }

    func testWithoutAContainerACaptureIsStillSentButNotPromisedForLater() async {
        let homeless = Outbox(directory: nil)
        StubServer.handler = offline
        let failed = await homeless.submit(listing(), through: sink)
        XCTAssertEqual(failed, .notStored(reason: "The server cannot be reached."))
        answer(201, #"{"created":true}"#)
        let saved = await homeless.submit(listing(), through: sink)
        XCTAssertEqual(saved, .saved(created: true))
    }

    func testASaveThatCouldNotBeWrittenStillDropsTheOlderEntry() async throws {
        StubServer.handler = offline
        _ = await outbox.submit(listing(price: 100), through: sink)
        // Read-only: the newer capture cannot be written, the older file is still there.
        let files = FileManager.default
        try files.setAttributes([.posixPermissions: 0o500], ofItemAtPath: directory.path)
        defer { try? files.setAttributes([.posixPermissions: 0o700], ofItemAtPath: directory.path) }
        StubServer.handler = { [directory] _, _ in
            // The request runs after the write was tried, so the file can go now.
            try FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: directory!.path)
            return (200, "{}")
        }
        _ = await outbox.submit(listing(price: 90), through: sink)
        let pending = await outbox.pending()
        XCTAssertTrue(pending.isEmpty)
    }

    func testARejectionForAnUnwrittenCaptureKeepsTheOlderEntry() async throws {
        StubServer.handler = offline
        _ = await outbox.submit(listing(price: 100), through: sink)
        let files = FileManager.default
        try files.setAttributes([.posixPermissions: 0o500], ofItemAtPath: directory.path)
        defer { try? files.setAttributes([.posixPermissions: 0o700], ofItemAtPath: directory.path) }
        StubServer.handler = { [directory] _, _ in
            // Writable again, so only the outbox's own choice keeps the older file.
            try FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: directory!.path)
            return (401, "{}")
        }
        let result = await outbox.submit(listing(price: 90), through: sink)
        XCTAssertEqual(result, .rejected(status: 401, message: "The server refused the token (401). In DuomoGrid, go to Settings, “This phone”, “Change connection”."))
        let pending = await outbox.pending()
        XCTAssertEqual(pending, [listing(price: 100).body])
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

    func testFlushWithEmptyTokenSendsNothing() async {
        StubServer.handler = offline
        _ = await outbox.submit(listing(), through: sink)
        StubServer.requests = []
        answer(201, #"{"created":true}"#)
        let emptySink = ServerSink(
            pairing: Pairing(server: "https://duomo.example.test", token: ""),
            session: StubServer.session()
        )
        let report = await outbox.flush(through: emptySink)
        XCTAssertEqual(report.sent, 0)
        XCTAssertEqual(report.waiting, 1)
        XCTAssertTrue(StubServer.requests.isEmpty)
        let pending = await outbox.pending()
        XCTAssertEqual(pending.count, 1)
    }
}
