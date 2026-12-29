import Foundation

/// `POST <server>/listings` with `Authorization: Bearer <token>`, the body exactly as `extension/popup.js` sends it.
/// The endpoint is an idempotent upsert on (source, externalId), so a resend from the outbox is safe.
/// The token goes into that header and nowhere else: not into a URL and not into a log.
public struct ServerSink: ListingSink {
    private let pairing: Pairing
    private let session: URLSession

    public init(pairing: Pairing, session: URLSession = ServerSink.defaultSession) {
        self.pairing = pairing
        self.session = session
    }

    public static let defaultSession: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 15
        configuration.timeoutIntervalForResource = 30
        return URLSession(configuration: configuration)
    }()

    func request(for body: Data, path: String = "/listings") -> URLRequest? {
        guard !pairing.token.isEmpty,
              let url = URL(string: pairing.server + path)
        else { return nil }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("Bearer \(pairing.token)", forHTTPHeaderField: "Authorization")
        request.httpBody = body
        return request
    }

    public func save(_ body: Data) async -> SaveResult {
        await post(body, path: "/listings")
    }

    public func reportOffline(_ identity: Data) async -> SaveResult {
        await post(identity, path: "/listings/offline")
    }

    private func post(_ body: Data, path: String) async -> SaveResult {
        guard !pairing.token.isEmpty else {
            return .retry(reason: String(localized: "DuomoGrid is not signed in yet."))
        }
        guard let request = request(for: body, path: path) else { return .retry(reason: String(localized: "The server address is not valid.")) }
        do {
            let (data, response) = try await session.data(for: request, delegate: NoRedirects())
            guard let http = response as? HTTPURLResponse else {
                return .retry(reason: String(localized: "The server cannot be reached."))
            }
            return Self.classify(status: http.statusCode, body: data)
        } catch {
            return .retry(reason: String(localized: "The server cannot be reached."))
        }
    }

    static func classify(status: Int, body: Data) -> SaveResult {
        let json = (try? JSONSerialization.jsonObject(with: body)) as? [String: Any]
        switch status {
        case 200..<300:
            return .saved(created: json?["created"] as? Bool ?? false, figures: ServerFigures(json: json))
        case 400..<500:
            return .rejected(status: status, message: rejection(status: status, json: json))
        default:
            return .retry(reason: String(localized: "The server answered \(status)."))
        }
    }

    private static func rejection(status: Int, json: [String: Any]?) -> String {
        let lead: String
        switch status {
        case 401: lead = String(localized: "The server refused the token (401). In DuomoGrid, go to Settings, “This phone”, “Change connection”.")
        case 400: lead = String(localized: "The server rejected the listing (400).")
        case 403: lead = String(localized: "The server or its proxy refused the request (403).")
        case 404: lead = String(localized: "This server has no /listings (404). Check the server URL.")
        case 422: lead = String(localized: "The server kept the stored listing: the page had no price, rent, area or rooms (422).")
        default: lead = String(localized: "The server rejected the listing (\(status)).")
        }
        let detail = (json?["message"] as? String ?? json?["error"] as? String ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines).prefix(200)
        return detail.isEmpty ? lead : "\(lead) \(detail)"
    }
}

/// A redirect is not followed, so the bearer header never travels to another address.
final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}
