import WebKit
import XCTest
@testable import DuomoShared

private let csv = "/listings/export?format=csv"

final class ExportRequestTests: XCTestCase {
    private func accepted(_ path: String, origin: String? = testPairing.server, mainFrame: Bool = true) -> ExportFormat? {
        ExportRequest.format(server: testPairing.server, origin: origin, isMainFrame: mainFrame, path: path)
    }

    func testTheTwoExportAddressesFromThePairedOrigin() {
        XCTAssertEqual(accepted(csv), .csv)
        XCTAssertEqual(accepted("/listings/export?format=json"), .json)
    }

    func testAnotherOriginOrAFrameIsRefused() {
        for origin in ["https://sso.example.test", "http://duomo.example.test", "https://duomo.example.test:8443", nil] {
            XCTAssertNil(accepted(csv, origin: origin), origin ?? "nil")
        }
        XCTAssertNil(accepted(csv, mainFrame: false))
    }

    func testAnyOtherPathIsRefused() {
        let paths = [
            "", "/listings", "/listings/export", "/listings/export?format=xml", "/listings/export?format=CSV",
            "\(csv)&token=x", "\(csv)#x", "\(csv)\n", "/api\(csv)", "https://duomo.example.test\(csv)",
            "//sso.example.test\(csv)", "/listings/x/../export?format=csv",
        ]
        for path in paths {
            XCTAssertNil(accepted(path), path)
        }
    }
}

/// The handler in a real web view, which says itself where a message comes from.
@MainActor
final class ExportMessageHandlerTests: XCTestCase {
    private func saved(from page: String) async throws -> [ExportFormat] {
        var formats: [ExportFormat] = []
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(
            ExportMessageHandler(server: testPairing.server) { formats.append($0) },
            name: ExportRequest.handlerName
        )
        let view = try await PageLoader().load("<p>desk</p>", as: URL(string: page)!, configuration: configuration)
        _ = try await view.callAsyncJavaScript(
            "window.webkit.messageHandlers.duomoExport.postMessage(path);",
            arguments: ["path": csv], in: nil, contentWorld: .page
        )
        // Messages arrive on the main queue after the script has returned; a second round trip lets them in.
        _ = try await view.callAsyncJavaScript("return 1;", arguments: [:], in: nil, contentWorld: .page)
        return formats
    }

    func testOnlyThePairedOriginIsHeard() async throws {
        let paired = try await saved(from: "https://duomo.example.test/")
        XCTAssertEqual(paired, [.csv])
        let other = try await saved(from: "https://sso.example.test/")
        XCTAssertEqual(other, [])
    }
}

/// Answers with the export's headers, or first with a redirect.
private final class ExportServer: URLProtocol {
    static var status = 200
    static var headers: [String: String] = [:]
    static var requests: [URLRequest] = []

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        Self.requests.append(request)
        let response = HTTPURLResponse(
            url: request.url!, statusCode: Self.status, httpVersion: nil, headerFields: Self.headers
        )!
        if Self.status == 302, let location = Self.headers["Location"].flatMap(URL.init(string:)) {
            client?.urlProtocol(self, wasRedirectedTo: URLRequest(url: location), redirectResponse: response)
        }
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data("title\n".utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
}

final class ExportDownloadTests: XCTestCase {
    private var files: TemporaryFiles!

    override func setUp() {
        ExportServer.requests = []
        files = TemporaryFiles(
            directory: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        )
    }

    override func tearDown() {
        files.removeAll()
    }

    private func download(
        status: Int = 200,
        type: String = "text/csv; charset=utf-8",
        disposition: String = "attachment; filename=\"duomogrid-2026-12-28.csv\""
    ) async -> URL? {
        ExportServer.status = status
        ExportServer.headers = [
            "Content-Type": type, "Content-Disposition": disposition, "Location": "https://files.example.test/x.csv",
        ]
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [ExportServer.self]
        return await ExportDownload(pairing: testPairing, session: URLSession(configuration: configuration), files: files)
            .fetch(.csv)
    }

    func testTheExportIsFetchedWithTheTokenAndKeepsTheServersName() async throws {
        let stored = await download()
        let file = try XCTUnwrap(stored)
        XCTAssertEqual(file.lastPathComponent, "duomogrid-2026-12-28.csv")
        XCTAssertEqual(try String(contentsOf: file, encoding: .utf8), "title\n")
        let sent = try XCTUnwrap(ExportServer.requests.first)
        XCTAssertEqual(sent.url?.absoluteString, "https://duomo.example.test\(csv)")
        XCTAssertEqual(sent.value(forHTTPHeaderField: "Authorization"), "Bearer test-token")
        files.remove(file)
        XCTAssertFalse(FileManager.default.fileExists(atPath: file.path))
    }

    func testNoOtherNameIsTakenFromTheAnswer() async {
        let file = await download(disposition: "attachment; filename=\"../../duomogrid-2026-12-28.csv\"")
        XCTAssertEqual(file?.lastPathComponent, "duomogrid.csv")
    }

    func testAnythingButTheExportIsNotStored() async {
        for (status, type) in [(200, "text/html"), (401, "text/csv")] {
            let file = await download(status: status, type: type)
            XCTAssertNil(file, "\(status) \(type)")
        }
    }

    func testARedirectIsNotFollowed() async {
        let file = await download(status: 302)
        XCTAssertNil(file)
        XCTAssertEqual(ExportServer.requests.map { $0.url?.host() }, ["duomo.example.test"])
    }
}
