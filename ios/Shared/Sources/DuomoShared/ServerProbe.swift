import Foundation

/// The first request to the server, without the token. For a server on the home network it makes iOS ask for the
/// Local Network permission now, in the app, and not on the first share.
public enum ServerProbe {
    /// Try `/health` until the server answers, the task is cancelled or `limit` has passed: requests fail until the
    /// permission prompt is answered. The last request may run past the limit by its own timeout.
    public static func reach(
        _ origin: String,
        within limit: Duration = .seconds(15),
        pause: Duration = .seconds(1),
        session: URLSession = .shared
    ) async {
        guard let url = URL(string: origin + "/health") else { return }
        var request = URLRequest(url: url)
        request.timeoutInterval = 5
        let deadline = ContinuousClock.now + limit
        repeat {
            if (try? await session.data(for: request)) != nil { return }
            try? await Task.sleep(for: pause)
        } while !Task.isCancelled && ContinuousClock.now < deadline
    }
}
