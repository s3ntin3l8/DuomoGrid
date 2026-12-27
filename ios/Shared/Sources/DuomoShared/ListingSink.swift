import Foundation

/// Where a captured listing goes. `ServerSink` is the only implementation; an on-device store would be a second one.
public protocol ListingSink: Sendable {
    /// Save one listing. `body` is `result.listing` from `duomoExtract`, as JSON.
    func save(_ body: Data) async -> SaveResult
    /// Report a gone listing. `identity` is its `GoneListing.identity`; `.saved` means the server has the report. It is
    /// never queued: sharing the link again reports again.
    func reportOffline(_ identity: Data) async -> SaveResult
}

public enum SaveResult: Equatable, Sendable {
    /// 2xx. `created` is the server's flag: true for a new row, false for an update. `figures` is nil when the answer
    /// carried no listing.
    case saved(created: Bool, figures: ServerFigures? = nil)
    /// The server answered and will answer the same again (4xx). Shown to the user, never retried.
    case rejected(status: Int, message: String)
    /// Offline, a timeout, a 5xx or a redirect. The listing waits in the outbox.
    case retry(reason: String)
    /// Like `.retry`, but the outbox could not keep the listing, so nothing will resend it. Only `Outbox.submit`
    /// answers this, never a sink.
    case notStored(reason: String)
}
