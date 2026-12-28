import Foundation
import WebKit
@testable import DuomoShared

/// Answers every request from a handler, so no test leaves the machine.
final class StubServer: URLProtocol {
    static var handler: ((URLRequest, Data) throws -> (Int, String))?
    static var requests: [(request: URLRequest, body: Data)] = []
    /// Where a 3xx answer redirects to.
    static var location: String?

    static func session() -> URLSession {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [StubServer.self]
        return URLSession(configuration: configuration)
    }

    static func reset() {
        handler = nil
        requests = []
        location = nil
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        let body = Self.read(request)
        Self.requests.append((request, body))
        do {
            guard let handler = Self.handler else { throw URLError(.notConnectedToInternet) }
            let (status, text) = try handler(request, body)
            let redirect = (300..<400).contains(status) ? Self.location : nil
            let response = HTTPURLResponse(
                url: request.url!, statusCode: status, httpVersion: nil,
                headerFields: redirect.map { ["Location": $0] }
            )!
            if let redirect, let url = URL(string: redirect) {
                // The loading system asks the task's delegate; unless it follows, the answer below stands.
                client?.urlProtocol(self, wasRedirectedTo: URLRequest(url: url), redirectResponse: response)
            }
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: Data(text.utf8))
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    /// URLSession hands a protocol the body as a stream.
    private static func read(_ request: URLRequest) -> Data {
        if let body = request.httpBody { return body }
        guard let stream = request.httpBodyStream else { return Data() }
        stream.open()
        defer { stream.close() }
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 4096)
        while stream.hasBytesAvailable {
            let count = stream.read(&buffer, maxLength: buffer.count)
            if count <= 0 { break }
            data.append(buffer, count: count)
        }
        return data
    }
}

let testPairing = Pairing(server: "https://duomo.example.test", token: "test-token")

func listing(id: String = "1", price: Int = 100, title: String = "Flat") -> Listing {
    let json = #"{"source":"immowelt","externalId":"\#(id)","title":"\#(title)","priceEur":\#(price),"v":1}"#
    return Listing(body: Data(json.utf8))!
}

/// Loads a page under a given address without fetching anything.
@MainActor
final class PageLoader: NSObject, WKNavigationDelegate {
    private var finished: CheckedContinuation<Void, Error>?

    func load(_ html: String, as url: URL, configuration: WKWebViewConfiguration? = nil) async throws -> WKWebView {
        let view = WKWebView(
            frame: CGRect(x: 0, y: 0, width: 390, height: 800),
            configuration: configuration ?? WKWebViewConfiguration()
        )
        view.navigationDelegate = self
        try await withCheckedThrowingContinuation { continuation in
            finished = continuation
            view.loadHTMLString(html, baseURL: url)
        }
        return view
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        finished?.resume()
        finished = nil
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        finished?.resume(throwing: error)
        finished = nil
    }
}
