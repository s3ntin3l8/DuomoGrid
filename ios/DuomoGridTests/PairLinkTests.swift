import XCTest
@testable import DuomoShared

final class PairLinkTests: XCTestCase {
    private let code = String(repeating: "a", count: 41) + "-_"
    private let server = "server=https%3A%2F%2Fduomo.example.test"

    func testALinkWithAndWithoutACode() throws {
        let plain = try XCTUnwrap(PairLink("duomogrid://pair?\(server)"))
        XCTAssertEqual(plain.server, testPairing.server)
        XCTAssertNil(plain.code)
        let coded = try XCTUnwrap(PairLink("duomogrid://pair?\(server)&code=\(code)"))
        XCTAssertEqual(coded.server, testPairing.server)
        XCTAssertEqual(coded.code, code)
    }

    func testTheTextFormHoldsNoCode() throws {
        let link = try XCTUnwrap(PairLink("duomogrid://pair?\(server)&code=\(code)"))
        XCTAssertEqual("\(link)", "PairLink(\(testPairing.server))")
    }

    func testEverythingElseIsRefused() {
        let refused = [
            "",
            "https://duomo.example.test",
            "duomogrid://listing/1",
            "other://pair?\(server)",
            "duomogrid://pair",
            "duomogrid://pair/x?\(server)",
            "duomogrid://someone@pair?\(server)",
            "duomogrid://pair?\(server)#x",
            // http
            "duomogrid://pair?server=http%3A%2F%2Fduomo.example.test",
            // a path in the address
            "duomogrid://pair?server=https%3A%2F%2Fduomo.example.test%2Fdesk",
            // credentials in the address
            "duomogrid://pair?server=https%3A%2F%2Fme%3Apw%40duomo.example.test",
            // a missing server
            "duomogrid://pair?code=\(code)",
            "duomogrid://pair?server=",
            // a second server
            "duomogrid://pair?\(server)&server=https%3A%2F%2Fother.example.test",
            "duomogrid://pair?\(server)&other=1",
            // a malformed code
            "duomogrid://pair?\(server)&code=",
            "duomogrid://pair?\(server)&code=short",
            "duomogrid://pair?\(server)&code=\(code)a",
            "duomogrid://pair?\(server)&code=\(code.dropLast())%2B",
            "duomogrid://pair?\(server)&code=\(code)%0A",
            "duomogrid://pair?\(server)&code=\(code)&code=\(code)",
        ]
        for text in refused {
            XCTAssertNil(PairLink(text), text)
        }
    }

    func testOnlyPairLinksAreAddressedToThePairing() throws {
        XCTAssertTrue(PairLink.isAddressed(try XCTUnwrap(URL(string: "duomogrid://pair?server=nonsense"))))
        XCTAssertFalse(PairLink.isAddressed(try XCTUnwrap(URL(string: "duomogrid://listing/1"))))
    }
}
