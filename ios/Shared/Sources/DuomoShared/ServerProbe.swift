import Foundation

/// The first request to the server, without the token. For a server on the home network it makes iOS ask for the
/// Local Network permission now, in the app, and not on the first share.
public enum ServerProbe {
    /// Send `request` until the server answers, the task is cancelled or `limit` has passed: requests fail until the
    /// permission prompt is answered. The last request may run past the limit by its own timeout. Nil without an
    /// answer.
    public static func reach(
        _ request: URLRequest,
        within limit: Duration = .seconds(15),
        pause: Duration = .seconds(1),
        session: URLSession = .shared,
        delegate: URLSessionTaskDelegate? = nil
    ) async -> (Data, URLResponse)? {
        let deadline = ContinuousClock.now + limit
        repeat {
            if let answer = try? await session.data(for: request, delegate: delegate) { return answer }
            try? await Task.sleep(for: pause)
        } while !Task.isCancelled && ContinuousClock.now < deadline
        return nil
    }
}
