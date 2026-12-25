import UniformTypeIdentifiers
import XCTest
@testable import DuomoShared

@MainActor
final class ShareModelTests: XCTestCase {
    private var directory: URL!
    private var outbox: Outbox!
    private let store = KeychainStore(service: "dev.duomogrid.tests.sharemodel", accessGroup: AppGroup.identifier)

    override func setUp() {
        StubServer.reset()
        store.delete()
        directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        outbox = Outbox(directory: directory)
    }

    override func tearDown() {
        store.delete()
        try? FileManager.default.removeItem(at: directory)
    }

    func testEmptyTokenShowsNotSignedInAndNeitherPostsNorQueues() async throws {
        try store.save(Pairing(server: "https://duomo.example.test", token: ""))
        StubServer.handler = { _, _ in (201, #"{"created":true}"#) }

        let model = ShareModel(
            keychain: store,
            outbox: outbox,
            sinkFactory: { ServerSink(pairing: $0, session: StubServer.session()) },
            completeRequest: {}
        )
        let provider = NSItemProvider(
            item: "https://www.immobilienscout24.de/expose/123456" as NSString,
            typeIdentifier: UTType.url.identifier
        )
        model.start([provider])
        // Yield briefly so any spawned Task would have a chance to run if it had been started.
        try await Task.sleep(for: .milliseconds(50))

        XCTAssertEqual(model.state, .blocked(.notSignedIn))
        XCTAssertEqual(
            model.state.message,
            "DuomoGrid is not signed in yet. Open the DuomoGrid app, sign in, then share again."
        )
        XCTAssertTrue(StubServer.requests.isEmpty)
        let pending = await outbox.pending()
        XCTAssertTrue(pending.isEmpty)
    }
}
