import XCTest
@testable import DuomoShared

/// A listing the portal says is gone: read, reported to the server, and shown as told or as failed.
final class GoneListingTests: XCTestCase {
    private let json = #"{"ok":false,"offline":true,"reason":"The portal says this listing is no longer online.","source":"immobilienscout24","externalId":"100000001","sourceUrl":"https://www.immobilienscout24.de/expose/100000001"}"#

    override func setUp() {
        StubServer.reset()
    }

    private func gone() throws -> GoneListing {
        guard case .gone(let gone) = Extraction.parse(json) else { throw XCTSkip("not parsed as gone") }
        return gone
    }

    func testTheRefusalCarriesTheIdentityAndItsReason() throws {
        guard case .gone(let gone) = Extraction.parse(json) else { return XCTFail() }
        XCTAssertEqual(gone.reason, "The portal says this listing is no longer online.")
        XCTAssertEqual(
            String(decoding: gone.identity, as: UTF8.self),
            #"{"externalId":"100000001","source":"immobilienscout24","sourceUrl":"https://www.immobilienscout24.de/expose/100000001"}"#
        )
    }

    func testItIsReportedOnceAndAgainAfterAFailure() throws {
        var session = CaptureSession()
        XCTAssertTrue(session.pageFinished())
        XCTAssertTrue(session.beginEvaluation())
        XCTAssertEqual(session.result(.gone(try gone()), manual: false), .report(try gone()))
        XCTAssertFalse(session.beginEvaluation())
        session.saveRejected()
        XCTAssertTrue(session.beginEvaluation())
    }

    func testTheReportGoesToListingsOfflineWithTheToken() async throws {
        StubServer.handler = { _, _ in (204, "") }
        let identity = try gone().identity
        let result = await ServerSink(pairing: testPairing, session: StubServer.session()).reportOffline(identity)
        let sent = try XCTUnwrap(StubServer.requests.first)
        XCTAssertEqual(sent.request.httpMethod, "POST")
        XCTAssertEqual(sent.request.url?.absoluteString, "https://duomo.example.test/listings/offline")
        XCTAssertEqual(sent.request.value(forHTTPHeaderField: "Authorization"), "Bearer test-token")
        XCTAssertEqual(sent.body, identity)
        let state = ShareState.forReport(result, reason: try gone().reason)
        XCTAssertEqual(state, .reported(reason: try gone().reason))
        XCTAssertEqual(state.heading, "No longer online")
    }

    func testAFailedReportIsShownAsFailed() async throws {
        let sink = ServerSink(pairing: testPairing, session: StubServer.session())
        let reason = try gone().reason
        // No handler: the server cannot be reached.
        let down = ShareState.forReport(await sink.reportOffline(try gone().identity), reason: reason)
        XCTAssertEqual(down, .notReported(reason: reason, message: "The server cannot be reached."))
        XCTAssertEqual(down.heading, "Not reported")
        for status in [401, 500] {
            StubServer.handler = { _, _ in (status, "") }
            let state = ShareState.forReport(await sink.reportOffline(try gone().identity), reason: reason)
            guard case .notReported = state else { return XCTFail("\(status)") }
        }
    }
}
