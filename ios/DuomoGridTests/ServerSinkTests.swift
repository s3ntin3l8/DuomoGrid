import XCTest
@testable import DuomoShared

final class ServerSinkTests: XCTestCase {
    override func setUp() {
        StubServer.reset()
    }

    func testRequestCarriesTheBearerHeaderAndTheListingAsJSON() async throws {
        StubServer.handler = { _, _ in (201, #"{"created":true}"#) }
        let sink = ServerSink(pairing: testPairing, session: StubServer.session())
        let result = await sink.save(listing().body)
        XCTAssertEqual(result, .saved(created: true))

        let sent = try XCTUnwrap(StubServer.requests.first)
        XCTAssertEqual(sent.request.httpMethod, "POST")
        XCTAssertEqual(sent.request.url?.absoluteString, "https://duomo.example.test/listings")
        XCTAssertEqual(sent.request.value(forHTTPHeaderField: "Authorization"), "Bearer test-token")
        XCTAssertEqual(sent.request.value(forHTTPHeaderField: "Content-Type"), "application/json")
        XCTAssertEqual(sent.body, listing().body)
        XCTAssertFalse(sent.request.url!.absoluteString.contains("test-token"))
    }

    func testOnlyOfflineServerErrorsAndRedirectsAreRetried() {
        for status in [500, 502, 503, 302] {
            guard case .retry = ServerSink.classify(status: status, body: Data()) else { return XCTFail("\(status)") }
        }
        for status in [400, 401, 403, 404, 408, 422, 429] {
            guard case .rejected = ServerSink.classify(status: status, body: Data()) else { return XCTFail("\(status)") }
        }
    }

    func testARejectionCarriesTheServersMessage() {
        let result = ServerSink.classify(status: 400, body: Data(#"{"error":"source is required"}"#.utf8))
        XCTAssertEqual(
            result, .rejected(status: 400, message: "The server rejected the listing (400). source is required")
        )
    }

    func testEmptyTokenNeverBuildsARequestOrSends() async {
        StubServer.handler = { _, _ in (201, #"{"created":true}"#) }
        let emptySink = ServerSink(
            pairing: Pairing(server: "https://duomo.example.test", token: ""),
            session: StubServer.session()
        )
        XCTAssertNil(emptySink.request(for: listing().body))
        let result = await emptySink.save(listing().body)
        XCTAssertEqual(result, .retry(reason: "DuomoGrid is not signed in yet."))
        XCTAssertTrue(StubServer.requests.isEmpty)
    }
}
