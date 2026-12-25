import DuomoShared
import Foundation

/// What the share sheet shows, and the words for it. `ShareView` only draws it.
enum ShareState: Equatable {
    enum Why: Equatable {
        case notPaired, notSignedIn
        case noLink(String)
    }

    /// The page is loading or being read, or (with `saving`) the listing is on its way to the server.
    case working(saving: Bool)
    /// `limitDeltaEur` is the monthly budget minus the monthly cost, negative when over. Nil when either is unknown.
    case saved(ListingCard, created: Bool, figures: ServerFigures?, limitDeltaEur: Double?)
    case queued(ListingCard, reason: String, waiting: Int)
    /// A development-area page: its available plots, waiting for the press.
    case area(title: String, available: Int, skipped: Int)
    case savingPlots(title: String, current: Int, total: Int)
    /// The one summary after the plots were sent.
    case plotsDone(title: String, report: Outbox.RunReport)
    /// The page could not be read as a single listing. `reason` comes from `extract.js` or the web view.
    case unreadable(reason: String)
    /// The server refused the listing, or it could neither be sent nor kept.
    case notSaved(ListingCard, message: String)
    /// Nothing can be read or saved as things stand.
    case blocked(Why)

    /// The state that stops a share before anything loads, sends or queues, or nil when `pairing` can save.
    static func forPairing(_ pairing: Pairing?) -> ShareState? {
        guard let pairing else { return .blocked(.notPaired) }
        return pairing.token.isEmpty ? .blocked(.notSignedIn) : nil
    }

    /// `waiting` is the number of listings in the outbox after the save.
    static func forResult(_ result: SaveResult, card: ListingCard, waiting: Int) -> ShareState {
        switch result {
        case .saved(let created, let figures):
            return .saved(card, created: created, figures: figures, limitDeltaEur: nil)
        case .retry(let reason):
            return .queued(card, reason: reason, waiting: waiting)
        case .rejected(_, let message):
            return .notSaved(card, message: message)
        case .notStored(let reason):
            let lost = "It could not be stored on this iPhone either. Share it again later."
            return .notSaved(card, message: "\(reason) \(lost)")
        }
    }

    /// How far `monthlyTotalEur` is under the budget. There is no limit when the budget is unset or 0.
    static func limitDelta(budgetEur: Double?, monthlyTotalEur: Double?) -> Double? {
        guard let budgetEur, budgetEur > 0, let monthlyTotalEur else { return nil }
        return budgetEur - monthlyTotalEur
    }

    var heading: String {
        switch self {
        case .working(let saving):
            return saving ? "Saving to your shortlist…" : "Reading the exposé"
        case .saved(_, let created, _, _):
            return created ? "Saved to your shortlist" : "Updated on your shortlist"
        case .queued:
            return "Kept on this phone"
        case .area(let title, _, _), .savingPlots(let title, _, _), .plotsDone(let title, _):
            // The area's name is published text and can be empty.
            return title.isEmpty ? "Development area" : title
        case .unreadable:
            return "Could not read this page"
        case .notSaved, .blocked:
            return "Not saved"
        }
    }

    /// The text under the heading, or nil when the state says it all.
    var message: String? {
        switch self {
        case .working(let saving):
            // The page may need a hand (a cookie banner, a slider) before it can be read.
            return saving ? nil : "If the page asks, decline cookies or solve the check."
        case .saved:
            return nil
        case .queued(_, let reason, _):
            let sent = "It is sent when the server answers, the next time you open DuomoGrid or share"
            return "\(reason) \(sent); costs and score appear then."
        case .area(_, let available, let skipped):
            var lines: [String] = []
            switch available {
            case 0: lines.append("No plots are available on this page.")
            case 1: lines.append("1 plot is available.")
            default: lines.append("\(available) plots are available.")
            }
            if skipped > 0 { lines.append("\(skipped) reserved, sold or otherwise unavailable.") }
            return lines.joined(separator: "\n")
        case .savingPlots(_, let current, let total):
            return "Saving \(current) of \(total)…"
        case .plotsDone(_, let report):
            return summary(of: report)
        case .unreadable(let reason):
            return "This page could not be read as a single listing.\n\(reason)"
        case .notSaved(_, let message):
            return message
        case .blocked(.notPaired):
            return "DuomoGrid is not paired yet. Open the DuomoGrid app, enter your server and token, then share again."
        case .blocked(.notSignedIn):
            return "DuomoGrid is not signed in yet. Open the DuomoGrid app, sign in, then share again."
        case .blocked(.noLink(let message)):
            return message
        }
    }

    /// The line under the buttons of a listing kept for later.
    var waitingText: String? {
        guard case .queued(_, _, let waiting) = self, waiting > 0 else { return nil }
        return waiting == 1
            ? "1 listing is waiting on this phone." : "\(waiting) listings are waiting on this phone."
    }

    /// The listing the sheet is about, when it has one.
    var card: ListingCard? {
        switch self {
        case .saved(let card, _, _, _), .queued(let card, _, _), .notSaved(let card, _): return card
        default: return nil
        }
    }

    private func summary(of report: Outbox.RunReport) -> String {
        var lines = [
            "\(report.saved) saved, \(report.updated) updated, \(report.waiting) waiting, \(report.refused) refused."
        ]
        if report.waiting > 0 { lines.append("Waiting plots are sent the next time you open DuomoGrid or share.") }
        if report.notStored > 0 {
            let plots = report.notStored == 1 ? "1 plot" : "\(report.notStored) plots"
            lines.append("Not saved: \(plots) could not be sent or stored on this iPhone. Share this page again.")
        }
        if report.notSent > 0 {
            let plots = report.notSent == 1 ? "1 plot was" : "\(report.notSent) plots were"
            lines.append("\(plots) not sent. Share this page again after pairing.")
        }
        if let message = report.message { lines.append(message) }
        return lines.joined(separator: "\n")
    }
}

/// The three figures of a saved listing. A nil text leaves its column empty.
struct ShareFigures: Equatable {
    let score: String?
    let verdict: String?
    let month: String?
    let limit: String?
    let overLimit: Bool

    /// Nil when the server's answer gives nothing to show.
    init?(card: ListingCard, figures: ServerFigures?, limitDeltaEur: Double?) {
        guard let figures else { return nil }
        // docs/design/DESIGN.md shows rentals and plots as not scored. The server does score a plot; that is hidden.
        let unscored = card.kind != .buy
        score = unscored ? "Not scored" : figures.score.map(String.init)
        verdict = unscored || figures.score == nil ? nil : figures.verdict
        month = figures.monthlyTotalEur.map(Listing.euros)
        limit = limitDeltaEur.map { "\(Listing.euros(abs($0))) \($0 < 0 ? "over" : "under")" }
        overLimit = (limitDeltaEur ?? 0) < 0
        if score == nil && month == nil { return nil }
    }
}
