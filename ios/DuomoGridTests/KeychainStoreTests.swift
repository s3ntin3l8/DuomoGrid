import XCTest
@testable import DuomoShared

final class KeychainStoreTests: XCTestCase {
    /// The app's real access group, so a missing App Group entitlement fails here.
    private let store = KeychainStore(service: "dev.duomogrid.tests", accessGroup: AppGroup.identifier)

    override func setUp() { store.delete() }
    override func tearDown() { store.delete() }

    func testRoundTrip() throws {
        XCTAssertNil(store.load())
        try store.save(testPairing)
        XCTAssertEqual(store.load(), testPairing)
        let next = Pairing(server: "https://other.example.test", token: "next-token")
        try store.save(next)
        XCTAssertEqual(store.load(), next)
        store.delete()
        XCTAssertNil(store.load())
    }

    func testEmptyTokenRoundTrip() throws {
        let emptyToken = Pairing(server: "https://duomo.example.test", token: "")
        try store.save(emptyToken)
        XCTAssertEqual(store.load(), emptyToken)
    }
}
