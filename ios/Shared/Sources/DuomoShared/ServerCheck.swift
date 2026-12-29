import Foundation

/// What `GET <origin>/auth/session` says about an address.
public enum AddressCheck: Equatable, Sendable {
    /// A DuomoGrid without a sign-in page: the user has to type its access token.
    case tokenNeeded
    /// A sign-in page stands in front. The desk opens without a token and the user signs in there.
    case signInPage
    case notDuomoGrid
    case noAnswer
}

/// What `POST <origin>/auth/pair` says about a typed token.
public enum TokenCheck: Equatable, Sendable {
    case accepted
    case refused
    /// The server has no `INGEST_TOKEN` set.
    case notConfigured
    /// The request was answered by a sign-in page, so the token never reached the server.
    case signInPage
    case notDuomoGrid
    case noAnswer
}

/// What `POST <origin>/auth/claim` says about a scanned one-time code.
public enum ClaimAnswer: Equatable, Sendable {
    case token(String)
    /// Unknown, used or older than five minutes.
    case expired
    /// The request was answered by a sign-in page, so the code never reached the server.
    case signInPage
    case notDuomoGrid
    case noAnswer
}

/// Asks a server whether it can be paired with. A redirect is never followed: the token and the one-time code reach
/// the origin they were typed or scanned for and no other. Nothing here logs.
public struct ServerCheck: Sendable {
    /// Keeps no cookie, cache or credential on the phone.
    private static let ephemeral = URLSession(configuration: .ephemeral)

    private let session: URLSession
    private let limit: Duration
    private let pause: Duration

    /// `limit` and `pause` are those of `ServerProbe.reach`, for the first request to a server.
    public init(session: URLSession? = nil, within limit: Duration = .seconds(15), pause: Duration = .seconds(1)) {
        self.session = session ?? Self.ephemeral
        self.limit = limit
        self.pause = pause
    }

    /// A typed address as the origin to pair with, or nil. Without a scheme it is https; see `Origins.pairable`.
    public static func origin(typed input: String) -> String? {
        let typed = input.trimmingCharacters(in: .whitespacesAndNewlines)
        return Origins.pairable(typed.contains("://") ? typed : "https://\(typed)")
    }

    /// Retries while nothing answers, until the task is cancelled.
    public func address(_ origin: String) async -> AddressCheck {
        guard let request = request(origin, "/auth/session", timeout: 5),
              let (data, response) = await ServerProbe.reach(
                  request, within: limit, pause: pause, session: session, delegate: NoRedirects()
              ),
              let status = (response as? HTTPURLResponse)?.statusCode
        else { return .noAnswer }
        switch status {
        case 200:
            let body = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
            switch body?["mode"] as? String {
            case "token": return .tokenNeeded
            case "proxy": return .signInPage
            default: return .notDuomoGrid
            }
        case 300..<400, 401, 403: return .signInPage
        default: return .notDuomoGrid
        }
    }

    public func token(_ origin: String, _ token: String) async -> TokenCheck {
        // Not sendable in a header as it is.
        guard !token.isEmpty, token.unicodeScalars.allSatisfy({ (0x20...0x7E).contains($0.value) })
        else { return .refused }
        guard var request = request(origin, "/auth/pair", timeout: 10) else { return .noAnswer }
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        // Without a type the body is taken for a form, which the server refuses with 415 before it looks at the token.
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data("{}".utf8)
        guard let (_, response) = try? await session.data(for: request, delegate: NoRedirects()),
              let status = (response as? HTTPURLResponse)?.statusCode
        else { return .noAnswer }
        switch status {
        case 200: return .accepted
        case 401: return .refused
        case 503: return .notConfigured
        case 300..<400, 403: return .signInPage
        default: return .notDuomoGrid
        }
    }

    /// Trades a one-time code for the token. The server answers that once. A scanned code is the first thing sent to
    /// its server, so this retries like `address` does while nothing answers.
    public func claim(_ origin: String, _ code: String) async -> ClaimAnswer {
        guard var request = request(origin, "/auth/claim", timeout: 10),
              let body = try? JSONSerialization.data(withJSONObject: ["code": code])
        else { return .noAnswer }
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = body
        guard let (data, response) = await ServerProbe.reach(
                  request, within: limit, pause: pause, session: session, delegate: NoRedirects()
              ),
              let status = (response as? HTTPURLResponse)?.statusCode
        else { return .noAnswer }
        switch status {
        case 200:
            let answer = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
            guard let token = answer?["ingestToken"] as? String, !token.isEmpty else { return .notDuomoGrid }
            return .token(token)
        case 404: return .expired
        case 300..<400, 401, 403: return .signInPage
        // Too many tries, or a server or proxy in trouble: the same code may still work.
        case 429, 500..<600: return .noAnswer
        default: return .notDuomoGrid
        }
    }

    private func request(_ origin: String, _ path: String, timeout: TimeInterval) -> URLRequest? {
        guard let url = URL(string: origin + path) else { return nil }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData)
        request.timeoutInterval = timeout
        request.httpShouldHandleCookies = false
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        return request
    }
}
