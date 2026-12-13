import WebKit
import XCTest
@testable import DuomoShared

@MainActor
final class DeskTokenTests: XCTestCase {
    private func storedToken(on page: String) async throws -> String? {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.userContentController.addUserScript(WKUserScript(
            source: DeskToken.script(for: testPairing), injectionTime: .atDocumentStart, forMainFrameOnly: true
        ))
        let view = try await PageLoader().load("<p>desk</p>", as: URL(string: page)!, configuration: configuration)
        let value = try await view.callAsyncJavaScript(
            "return window.localStorage.getItem('duomo.token');", arguments: [:], in: nil, contentWorld: .page
        )
        return value as? String
    }

    func testTheTokenIsSetOnThePairedOrigin() async throws {
        let token = try await storedToken(on: "https://duomo.example.test/")
        XCTAssertEqual(token, "test-token")
    }

    func testTheTokenIsNotSetOnAnyOtherOrigin() async throws {
        for page in ["https://sso.example.test/", "http://duomo.example.test/", "https://duomo.example.test:8443/"] {
            let token = try await storedToken(on: page)
            XCTAssertNil(token, page)
        }
    }
}
