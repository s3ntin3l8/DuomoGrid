import WebKit
import XCTest
@testable import DuomoShared

/// Loads the Vitest suite's saved exposés into a real web view, runs the `extract.js` bundled in the share extension
/// the way the share screen does, and checks what `test/extension/extract-page.test.ts` and `extract.test.ts` assert.
@MainActor
final class ExtractFixtureTests: XCTestCase {
    private func bundled(_ name: String) throws -> String {
        let plugins = try XCTUnwrap(Bundle.main.builtInPlugInsURL)
        let url = plugins.appendingPathComponent("ShareExtension.appex/\(name).js")
        return try String(contentsOf: url, encoding: .utf8)
    }

    private func load(_ fixture: String, _ href: String) async throws -> WKWebView {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "fixtures", withExtension: nil))
        let html = try String(contentsOf: url.appendingPathComponent(fixture), encoding: .utf8)
        return try await PageLoader().load(html, as: URL(string: href)!)
    }

    private func extract(_ fixture: String, _ href: String) async throws -> Extraction {
        let view = try await load(fixture, href)
        return await view.duomoExtract(source: try bundled("extract"))
    }

    /// Asserts that `result.listing` has these values. `NSNull` means null.
    private func assert(
        _ extraction: Extraction, has expected: [String: Any], file: StaticString = #filePath, line: UInt = #line
    ) throws {
        guard case .listing(let listing) = extraction else {
            return XCTFail("\(extraction)", file: file, line: line)
        }
        let actual = try XCTUnwrap(JSONSerialization.jsonObject(with: listing.body) as? [String: Any])
        for (key, value) in expected {
            XCTAssertEqual(actual[key] as? NSObject, value as? NSObject, key, file: file, line: line)
        }
    }

    func testImmoScout24() async throws {
        try assert(await extract("synthetic-expose.html", "https://www.immobilienscout24.de/expose/999001"), has: [
            "source": "immobilienscout24", "externalId": "999001", "title": "Altstadt apartment",
            "priceEur": 465000, "livingAreaM2": 92.5, "plotAreaM2": 520, "city": "Landshut",
            "postalCode": "84028", "state": "Bayern", "latitude": 48.537, "longitude": 12.152,
            "propertyType": "apartment", "listingKind": "sale",
        ])
    }

    func testImmoScout24CurrentLayout() async throws {
        try assert(await extract("synthetic-is24-current.html", "https://www.immobilienscout24.de/expose/999002"), has: [
            "externalId": "999002", "priceEur": 300000, "livingAreaM2": 80.5, "rooms": 3, "city": "Testdorf",
            "district": NSNull(), "postalCode": "80000", "state": "Bayern", "latitude": 48.5, "longitude": 11.5,
            "locationPrecision": "approximate", "street": NSNull(), "energyClass": "B",
            "provisionText": "siehe Sonstiges", "rentedOut": false, "parkingSpaces": 2, "parkingPriceEur": 10000,
        ])
    }

    func testImmowelt() async throws {
        try assert(await extract("synthetic-immowelt.html", "https://www.immowelt.de/expose/iw-77"), has: [
            "source": "immowelt", "externalId": "iw-77", "title": "Isar house", "priceEur": 210000,
            "livingAreaM2": 118, "plotAreaM2": 640, "city": "Landshut", "postalCode": "84028",
            "state": "Bayern", "latitude": 48.537, "longitude": 12.151, "propertyType": "house",
            "listingKind": "sale",
        ])
    }

    func testImmoweltCurrentLayout() async throws {
        let href = "https://www.immowelt.de/expose/11111111-2222-3333-4444-555555555555"
        try assert(await extract("synthetic-immowelt-current.html", href), has: [
            "source": "immowelt", "externalId": "11111111-2222-3333-4444-555555555555",
            "title": "Helle Wohnung im Testdorf", "priceEur": 250000, "livingAreaM2": 90.5, "rooms": 3,
            "city": "Testdorf", "postalCode": "80000", "state": "Bayern", "latitude": 48.1, "longitude": 11.1,
            "locationPrecision": "approximate", "propertyType": "apartment", "listingKind": "sale",
            "yearBuilt": 1985, "energyClass": "D", "provisionPercent": 3.57, "energySource": "Pellets",
            "portalPreviousPriceEur": 270000,
        ])
    }

    func testRentals() async throws {
        try assert(await extract("synthetic-is24-rent.html", "https://www.immobilienscout24.de/expose/999003"), has: [
            "source": "immobilienscout24", "propertyType": "apartment", "listingKind": "rent", "priceEur": 800,
            "coldRentEur": 800, "warmRentEur": 1050, "depositEur": 2400, "hausgeldEur": NSNull(),
        ])
        try assert(await extract("synthetic-immowelt-rent.html", "https://www.immowelt.de/expose/rental-house"), has: [
            "source": "immowelt", "propertyType": "house", "listingKind": "rent", "priceEur": 900,
            "coldRentEur": 900, "warmRentEur": 1200, "depositEur": 2700, "hausgeldEur": NSNull(),
        ])
    }

    func testRefusals() async throws {
        let check = try await extract("synthetic-is24-interstitial.html", "https://www.immobilienscout24.de/expose/123")
        XCTAssertEqual(check, .refused("The exposé has not loaded yet. Wait for the page, then try again."))
        let list = try await extract(
            "synthetic-expose.html", "https://www.immobilienscout24.de/Suche/de/bayern/landshut/wohnung-kaufen"
        )
        XCTAssertEqual(list, .refused("Open a single listing on ImmoScout24 or Immowelt, not a results page."))
    }

    func testGonePages() async throws {
        let href = "https://www.immobilienscout24.de/expose/100000001"
        for fixture in ["synthetic-is24-deactivated.html", "synthetic-is24-deleted.html"] {
            guard case .gone(let gone) = try await extract(fixture, href) else { return XCTFail(fixture) }
            XCTAssertEqual(gone.reason, "The portal says this listing is no longer online.", fixture)
        }
    }

    private let areaPage = "https://www.baupilot.com/beispieldorf/am-musterhang"

    private func assertArea(_ extraction: Extraction, file: StaticString = #filePath, line: UInt = #line) throws {
        guard case .area(let area) = extraction else {
            return XCTFail("\(extraction)", file: file, line: line)
        }
        XCTAssertEqual(area.title, "Baugebiet '„Am Musterhang“'", file: file, line: line)
        XCTAssertEqual(area.skipped, 2, file: file, line: line)
        XCTAssertEqual(
            area.listings.map(\.key), ["baupilot:GR99001", "baupilot:GR99004", "baupilot:GR99005"],
            file: file, line: line
        )
        XCTAssertEqual(area.listings.map(\.priceEur), [102315, 215660, 93620], file: file, line: line)
    }

    func testABaupilotArea() async throws {
        try assertArea(await extract("synthetic-baupilot-area.html", areaPage))
    }

    func testTheSafariPreprocessingFileReadsAnArea() async throws {
        try assertArea(await preprocessed("synthetic-baupilot-area.html", areaPage))
    }

    /// A plot URL has one segment more than an area's: both paths must still read it as one listing.
    func testASingleBaupilotPlot() async throws {
        let plotPage = areaPage + "/bauplatz-testweg-haus-nr-07"
        let expected: [String: Any] = ["source": "baupilot", "propertyType": "land"]
        try assert(await extract("synthetic-baupilot.html", plotPage), has: expected)
        try assert(await preprocessed("synthetic-baupilot.html", plotPage), has: expected)
    }

    /// The file Safari runs: it must hand the extension the same result.
    func testTheSafariPreprocessingFile() async throws {
        let extraction = try await preprocessed(
            "synthetic-expose.html", "https://www.immobilienscout24.de/expose/999001"
        )
        try assert(extraction, has: ["externalId": "999001", "priceEur": 465000])
    }

    private func preprocessed(_ fixture: String, _ href: String) async throws -> Extraction {
        let view = try await load(fixture, href)
        let script = try bundled("Preprocess") + """

        ;var handed; ExtensionPreprocessingJS.run({ completionFunction: function (value) { handed = value; } });
        return handed.result;
        """
        let result = try await view.callAsyncJavaScript(script, arguments: [:], in: nil, contentWorld: .defaultClient)
        return Extraction.parse(result as? String)
    }
}
