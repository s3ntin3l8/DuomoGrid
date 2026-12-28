import WebKit
import XCTest
@testable import DuomoShared

private let listingId = "0b7d3f6a-1c2e-4a5b-9d8f-2e4c6a8b0d1f"
private let fileId = "9A1C4E7B-3D5F-4b2a-8c6e-1f0a2b4c6d8e"
private let attachment = "/listings/\(listingId)/attachments/\(fileId)"

final class PdfRequestTests: XCTestCase {
    private func accepted(_ path: String, origin: String? = testPairing.server, mainFrame: Bool = true) -> String? {
        PdfRequest.attachmentId(server: testPairing.server, origin: origin, isMainFrame: mainFrame, path: path)
    }

    func testAnAttachmentPathFromThePairedOrigin() {
        XCTAssertEqual(accepted(attachment), fileId)
    }

    func testAnotherOriginOrAFrameIsRefused() {
        for origin in ["https://sso.example.test", "http://duomo.example.test", "https://duomo.example.test:8443", nil] {
            XCTAssertNil(accepted(attachment, origin: origin), origin ?? "nil")
        }
        XCTAssertNil(accepted(attachment, mainFrame: false))
    }

    func testAnythingButTheExactPathIsRefused() {
        let paths = [
            "https://sso.example.test\(attachment)",
            "https://duomo.example.test\(attachment)",
            "//sso.example.test\(attachment)",
            "\(attachment)/",
            "\(attachment)/extra",
            "/extra\(attachment)",
            "\(attachment)/..",
            "/listings/\(listingId)/attachments/../\(fileId)",
            "/listings/../listings/\(listingId)/attachments/\(fileId)",
            "/listings/\(listingId)/attachments/%2e%2e",
            "\(attachment)?token=x",
            "\(attachment)#page=1",
            "\(attachment)\n",
            "/listings/1/attachments/2",
            "",
        ]
        for path in paths {
            XCTAssertNil(accepted(path), path)
        }
    }
}

/// The handler in a real web view, which says itself where a message comes from.
@MainActor
final class PdfMessageHandlerTests: XCTestCase {
    private func opened(from page: String, script: String) async throws -> [String] {
        var paths: [String] = []
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(
            PdfMessageHandler(server: testPairing.server) { path, _ in paths.append(path) },
            name: PdfRequest.handlerName
        )
        let view = try await PageLoader().load("<p>desk</p>", as: URL(string: page)!, configuration: configuration)
        _ = try await view.callAsyncJavaScript(script, arguments: ["path": attachment], in: nil, contentWorld: .page)
        // Messages arrive on the main queue after the script has returned; a second round trip lets them in.
        _ = try await view.callAsyncJavaScript("return 1;", arguments: [:], in: nil, contentWorld: .page)
        return paths
    }

    private let post = "window.webkit.messageHandlers.duomoPdf.postMessage(path);"

    func testThePairedOriginIsHeard() async throws {
        let paths = try await opened(from: "https://duomo.example.test/", script: post)
        XCTAssertEqual(paths, [attachment])
    }

    func testAnotherOriginIsNotHeard() async throws {
        let paths = try await opened(from: "https://sso.example.test/", script: post)
        XCTAssertEqual(paths, [])
    }

    func testAFrameIsNotHeard() async throws {
        let paths = try await opened(from: "https://duomo.example.test/", script: """
        const frame = document.createElement("iframe");
        document.body.appendChild(frame);
        frame.contentWindow.webkit.messageHandlers.duomoPdf.postMessage(path);
        """)
        XCTAssertEqual(paths, [])
    }
}

/// Answers the first request with a redirect, as a server or its proxy would, and every other one with a PDF.
private final class RedirectingServer: URLProtocol {
    static var location = ""
    static var requests: [URLRequest] = []

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        Self.requests.append(request)
        let first = Self.requests.count == 1
        let response = HTTPURLResponse(
            url: request.url!, statusCode: first ? 302 : 200, httpVersion: nil,
            headerFields: first ? ["Location": Self.location] : ["Content-Type": "application/pdf"]
        )!
        if first {
            client?.urlProtocol(self, wasRedirectedTo: URLRequest(url: URL(string: Self.location)!), redirectResponse: response)
        }
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data("%PDF-1.4".utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
}

final class PdfDownloadTests: XCTestCase {
    private var files: TemporaryFiles!
    private var directory: URL!

    override func setUp() {
        StubServer.reset()
        RedirectingServer.requests = []
        RedirectingServer.location = "https://files.example.test/plan.pdf"
        directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        files = TemporaryFiles(directory: directory)
    }

    override func tearDown() {
        files.removeAll()
    }

    private func download(_ session: URLSession, pairing: Pairing = testPairing) async -> URL? {
        await PdfDownload(pairing: pairing, session: session, files: files).fetch(path: attachment, attachmentId: fileId)
    }

    private func typed(_ status: Int, _ type: String) -> URLSession {
        TypedServer.status = status
        TypedServer.type = type
        TypedServer.requests = []
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [TypedServer.self]
        return URLSession(configuration: configuration)
    }

    func testThePdfIsFetchedWithTheTokenAndStored() async throws {
        let stored = await download(typed(200, "application/pdf"))
        let file = try XCTUnwrap(stored)
        XCTAssertEqual(file.lastPathComponent, "\(fileId).pdf")
        XCTAssertEqual(try String(contentsOf: file, encoding: .utf8), "%PDF-1.4")
        let sent = try XCTUnwrap(TypedServer.requests.first)
        XCTAssertEqual(sent.url?.absoluteString, "https://duomo.example.test\(attachment)")
        XCTAssertEqual(sent.value(forHTTPHeaderField: "Authorization"), "Bearer test-token")
    }

    func testARedirectToAnotherOriginIsRefused() async {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [RedirectingServer.self]
        let file = await download(URLSession(configuration: configuration))
        XCTAssertNil(file)
        XCTAssertEqual(RedirectingServer.requests.map { $0.url?.host() }, ["duomo.example.test"])
    }

    func testAnythingButAPdfIsNotStored() async {
        for (status, type) in [(200, "text/html"), (401, "application/pdf"), (404, "application/json")] {
            let file = await download(typed(status, type))
            XCTAssertNil(file, "\(status) \(type)")
        }
        XCTAssertFalse(FileManager.default.fileExists(atPath: directory.path))
    }

    func testAnEmptyTokenSendsNothing() async {
        let file = await download(StubServer.session(), pairing: Pairing(server: testPairing.server, token: ""))
        XCTAssertNil(file)
        XCTAssertTrue(StubServer.requests.isEmpty)
    }

    func testOneFileOrAllAreDeleted() async throws {
        let session = typed(200, "application/pdf")
        let storedFirst = await download(session)
        let storedSecond = await download(session)
        let first = try XCTUnwrap(storedFirst)
        let second = try XCTUnwrap(storedSecond)
        files.remove(first)
        XCTAssertFalse(FileManager.default.fileExists(atPath: first.path))
        XCTAssertTrue(FileManager.default.fileExists(atPath: second.path))
        files.removeAll()
        XCTAssertFalse(FileManager.default.fileExists(atPath: second.path))
    }
}

private final class TypedServer: URLProtocol {
    static var status = 200
    static var type = "application/pdf"
    static var requests: [URLRequest] = []

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        Self.requests.append(request)
        let response = HTTPURLResponse(
            url: request.url!, statusCode: Self.status, httpVersion: nil, headerFields: ["Content-Type": Self.type]
        )!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data("%PDF-1.4".utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
}
