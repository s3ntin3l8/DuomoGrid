import Foundation

/// Whether the bar with "Connection" is above the desk. The desk's Settings lead to the connection too, so the bar is
/// only there when they may be out of reach. Times are seconds of one monotonic clock. The Android app has the same
/// rules (`DeskBar.kt`).
public struct DeskBar: Equatable, Sendable {
    /// How long a loaded page may stay silent: after that it is an older server's.
    static let silent: TimeInterval = 5
    /// A page that never finishes loading gets longer.
    static let loading: TimeInterval = 15

    /// The page is of another origin than the paired one, such as the sign-in.
    private var elsewhere = false
    /// `ready` or `gate`, as the page last said.
    private var said: DeskMessage?
    private var startedAt: TimeInterval
    private var loadedAt: TimeInterval?

    /// A web view that is about to load the desk.
    public init(now: TimeInterval) {
        startedAt = now
    }

    /// Another page has taken the place of the last one, so nothing that one said counts. Until then the last one
    /// stays on screen.
    public mutating func committed(paired: Bool, now: TimeInterval) {
        elsewhere = !paired
        said = nil
        startedAt = now
        loadedAt = nil
    }

    /// The load ended. Only the first time counts.
    public mutating func finished(paired: Bool, now: TimeInterval) {
        elsewhere = !paired
        loadedAt = loadedAt ?? now
    }

    /// A message from the paired origin.
    public mutating func heard(_ message: DeskMessage) {
        guard message != .changeConnection else { return }
        elsewhere = false
        said = message
    }

    /// `notice`: the sentence about a token that was not handed out is shown.
    public func visible(now: TimeInterval, notice: Bool) -> Bool {
        notice || elsewhere || said == .gate || (said == nil && now >= deadline)
    }

    /// How long until time alone shows the bar, or nil when it will not.
    public func dueIn(now: TimeInterval) -> TimeInterval? {
        said != nil || visible(now: now, notice: false) ? nil : deadline - now
    }

    private var deadline: TimeInterval {
        loadedAt.map { $0 + Self.silent } ?? startedAt + Self.loading
    }
}
