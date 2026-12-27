import Foundation

/// The capture state of one shared URL in the share web view.
///
/// A page finishes loading more than once (a bot check reloads it). Only the first finish of a navigation starts the
/// loop, and only while no loop runs, so there is never more than one. The loop evaluates `extract.js` once a second
/// until the page yields a listing or 20 s have passed. The Capture button evaluates once, never while another
/// evaluation is in flight. Once a listing or an area is handed out, nothing else is,
/// unless a listing's save was rejected.
public struct CaptureSession {
    public enum Next: Equatable {
        /// Save this listing.
        case save(Listing)
        /// Ask whether to save this area's plots. Nothing is posted before the press.
        case offer(Area)
        /// Tell the server that this listing is gone.
        case report(GoneListing)
        /// Evaluate again in a second.
        case retry
        /// The 20 s are up. Offer Capture.
        case gaveUp(String)
        /// A manual Capture found nothing to save.
        case refused(String)
        /// A stale or redundant result.
        case ignore
    }

    public static let notLoaded = "The exposé has not loaded yet. Wait for the page, then try again."

    public private(set) var isLooping = false
    private let now: () -> Date
    private let window: TimeInterval
    private var navigation = 0
    private var loopNavigation = -1
    private var deadline = Date.distantPast
    private var evaluating = false
    private var saving = false

    public init(window: TimeInterval = 20, now: @escaping () -> Date = Date.init) {
        self.window = window
        self.now = now
    }

    public mutating func pageStarted() {
        navigation += 1
    }

    /// True when this call starts the loop; the caller then evaluates.
    public mutating func pageFinished() -> Bool {
        if saving || isLooping || loopNavigation == navigation { return false }
        isLooping = true
        loopNavigation = navigation
        deadline = now().addingTimeInterval(window)
        return true
    }

    /// True when an evaluation may start now.
    public mutating func beginEvaluation() -> Bool {
        if evaluating || saving { return false }
        evaluating = true
        return true
    }

    public mutating func result(_ extraction: Extraction, manual: Bool) -> Next {
        evaluating = false
        if saving { return .ignore }
        switch extraction {
        case .listing(let listing):
            saving = true
            isLooping = false
            return .save(listing)
        case .area(let area):
            saving = true
            isLooping = false
            return .offer(area)
        case .gone(let gone):
            saving = true
            isLooping = false
            return .report(gone)
        case .refused(let reason):
            if manual { return .refused(reason) }
            return afterMiss(reason)
        }
    }

    /// A loop tick could not start because a manual evaluation was in flight.
    public mutating func tickSkipped() -> Next {
        saving ? .ignore : afterMiss(Self.notLoaded)
    }

    /// The save was rejected, or a report failed. Capture may run again.
    public mutating func saveRejected() {
        saving = false
    }

    private mutating func afterMiss(_ reason: String) -> Next {
        guard isLooping else { return .ignore }
        if now() < deadline { return .retry }
        isLooping = false
        return .gaveUp(reason)
    }
}
