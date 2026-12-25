import UniformTypeIdentifiers
import XCTest
@testable import DuomoShared

final class SharedPayloadTests: XCTestCase {
    private let link = URL(string: "https://www.immowelt.de/expose/abc")!

    private func provider(_ item: NSSecureCoding, _ type: UTType) -> NSItemProvider {
        NSItemProvider(item: item, typeIdentifier: type.identifier)
    }

    private func preprocessing(_ result: String) -> NSItemProvider {
        let results = [NSExtensionJavaScriptPreprocessingResultsKey: ["result": result]]
        return provider(results as NSDictionary, .propertyList)
    }

    func testSafarisResultWinsOverAURL() async {
        let payload = await SharedPayload.read([
            provider(link as NSURL, .url),
            preprocessing(#"{"ok":false,"reason":"Open one home, not the list."}"#),
        ])
        XCTAssertEqual(payload, .page(.refused("Open one home, not the list.")))
    }

    func testAnAreaResultIsManyListings() async {
        let payload = await SharedPayload.read([preprocessing(
            #"{"ok":true,"title":"Am Hang","skipped":2,"listings":[{"externalId":"1"},{"externalId":"2"}]}"#
        )])
        guard case .page(.area(let area)) = payload else { return XCTFail("\(payload)") }
        XCTAssertEqual(area.title, "Am Hang")
        XCTAssertEqual(area.skipped, 2)
        XCTAssertEqual(area.listings.map(\.body), [Data(#"{"externalId":"1"}"#.utf8), Data(#"{"externalId":"2"}"#.utf8)])
    }

    func testAURLIsLoaded() async {
        let payload = await SharedPayload.read([provider(link as NSURL, .url)])
        XCTAssertEqual(payload, .link(link))
    }

    func testTheLinkIsTakenOutOfText() async {
        let text = "Exposé: https://www.immobilienscout24.de/expose/5 ansehen" as NSString
        let payload = await SharedPayload.read([provider(text, .plainText)])
        XCTAssertEqual(payload, .link(URL(string: "https://www.immobilienscout24.de/expose/5")!))
    }

    func testTextWithoutAPortalLinkSavesNothing() async {
        let payload = await SharedPayload.read([provider("Hallo https://example.org" as NSString, .plainText)])
        XCTAssertEqual(payload, .unusable(SharedPayload.noPortalLink))
    }
}
