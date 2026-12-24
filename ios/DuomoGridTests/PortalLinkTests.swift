import XCTest
@testable import DuomoShared

final class PortalLinkTests: XCTestCase {
    func testALinkWithProseAroundIt() {
        let text = "Schau dir diese Wohnung an:\nhttps://www.immobilienscout24.de/expose/123?utm=app. Viele Grüße"
        XCTAssertEqual(PortalLink.first(in: text)?.absoluteString, "https://www.immobilienscout24.de/expose/123?utm=app")
        let wrapped = "Mehr (https://immowelt.de/expose/abc) oder https://example.org"
        XCTAssertEqual(PortalLink.first(in: wrapped)?.absoluteString, "https://immowelt.de/expose/abc")
    }

    func testABareLink() {
        let link = "https://www.immowelt.de/expose/11111111-2222"
        XCTAssertEqual(PortalLink.first(in: link)?.absoluteString, link)
    }

    func testAnotherLinkBeforeThePortalLinkIsSkipped() {
        let text = "https://example.org/a https://www.immobilienscout24.de/expose/9"
        XCTAssertEqual(PortalLink.first(in: text)?.absoluteString, "https://www.immobilienscout24.de/expose/9")
    }

    func testABaupilotPlotLink() {
        let link = "https://www.baupilot.com/beispieldorf/am-hang/bauplatz-1"
        XCTAssertEqual(PortalLink.first(in: "Schau mal: \(link).")?.absoluteString, link)
        XCTAssertNil(PortalLink.first(in: "https://baupilot.com.example.org/a/b/c"))
    }

    func testTextWithNoPortalLink() {
        XCTAssertNil(PortalLink.first(in: "Nur ein Text ohne Link"))
        XCTAssertNil(PortalLink.first(in: "https://example.org/expose/1"))
        XCTAssertNil(PortalLink.first(in: "https://immowelt.de.example.org/expose/1"))
        XCTAssertNil(PortalLink.first(in: ""))
    }
}
