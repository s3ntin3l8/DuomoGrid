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
    /// The portal says the listing is gone, and the server is being told.
    case reporting
    /// The server has the report. `reason` comes from `extract.js`.
    case reported(reason: String)
    /// The report failed with `message`. Nothing is queued.
    case notReported(reason: String, message: String)
    /// `limitDeltaEur` is the monthly budget minus `ServerFigures.budgetMonthlyEur`, negative when over. Nil when either is unknown.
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
            let lost = String(localized: "It could not be stored on this iPhone either. Share it again later.")
            return .notSaved(card, message: "\(reason) \(lost)")
        }
    }

    /// What the sheet shows after the report of a gone listing.
    static func forReport(_ result: SaveResult, reason: String) -> ShareState {
        switch result {
        case .saved: return .reported(reason: reason)
        case .rejected(_, let message): return .notReported(reason: reason, message: message)
        case .retry(let message), .notStored(let message): return .notReported(reason: reason, message: message)
        }
    }

    /// How far `monthlyEur` is under the budget. There is no limit when the budget is unset or 0.
    static func limitDelta(budgetEur: Double?, monthlyEur: Double?) -> Double? {
        guard let budgetEur, budgetEur > 0, let monthlyEur else { return nil }
        return budgetEur - monthlyEur
    }

    var heading: String {
        switch self {
        case .working(let saving):
            return saving ? String(localized: "Saving to your shortlist…") : String(localized: "Reading the exposé")
        case .reporting:
            return String(localized: "Telling DuomoGrid…")
        case .reported:
            return String(localized: "No longer online")
        case .notReported:
            return String(localized: "Not reported")
        case .saved(_, let created, _, _):
            return created
                ? String(localized: "Saved to your shortlist") : String(localized: "Updated on your shortlist")
        case .queued:
            return String(localized: "Kept on this phone")
        case .area(let title, _, _), .savingPlots(let title, _, _), .plotsDone(let title, _):
            // The area's name is published text and can be empty.
            return title.isEmpty ? String(localized: "Development area") : title
        case .unreadable:
            return String(localized: "Could not read this page")
        case .notSaved, .blocked:
            return String(localized: "Not saved")
        }
    }

    /// The text under the heading, or nil when the state says it all.
    var message: String? {
        switch self {
        case .working(let saving):
            // The page may need a hand (a cookie banner, a slider) before it can be read.
            return saving ? nil : String(localized: "If the page asks, decline cookies or solve the check.")
        case .saved, .reporting:
            return nil
        case .reported(let reason):
            let told = String(localized: "DuomoGrid was told. If the listing is on your shortlist, it is marked as offline.")
            return "\(Refusal.localized(reason))\n\(told)"
        case .notReported(let reason, let message):
            let again = String(localized: "Share the link again to report it.")
            return "\(Refusal.localized(reason))\n\(message)\n\(again)"
        case .queued(_, let reason, _):
            let sent = String(localized: "It is sent when the server answers, the next time you open DuomoGrid or share; costs and score appear then.")
            return "\(reason) \(sent)"
        case .area(_, let available, let skipped):
            var lines: [String] = []
            lines.append(available == 0
                ? String(localized: "No plots are available on this page.")
                : String(localized: "\(available) plots are available."))
            if skipped > 0 { lines.append(String(localized: "\(skipped) reserved, sold or otherwise unavailable.")) }
            return lines.joined(separator: "\n")
        case .savingPlots(_, let current, let total):
            return String(localized: "Saving \(current) of \(total)…")
        case .plotsDone(_, let report):
            return summary(of: report)
        case .unreadable(let reason):
            let lead = String(localized: "This page could not be read as a single listing.")
            return "\(lead)\n\(Refusal.localized(reason))"
        case .notSaved(_, let message):
            return message
        case .blocked(.notPaired):
            return String(localized: "DuomoGrid is not paired yet. Open the DuomoGrid app, enter your server and token, then share again.")
        case .blocked(.notSignedIn):
            return String(localized: "DuomoGrid is not signed in yet. Open the DuomoGrid app, sign in, then share again.")
        case .blocked(.noLink(let message)):
            return message
        }
    }

    /// The line under the buttons of a listing kept for later.
    var waitingText: String? {
        guard case .queued(_, _, let waiting) = self, waiting > 0 else { return nil }
        return String(localized: "\(waiting) listings are waiting on this phone.")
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
            String(localized: "\(report.saved) saved, \(report.updated) updated, \(report.waiting) waiting, \(report.refused) refused.")
        ]
        if report.waiting > 0 { lines.append(String(localized: "Waiting plots are sent the next time you open DuomoGrid or share.")) }
        if report.notStored > 0 {
            lines.append(String(localized: "Not saved: \(report.notStored) plots could not be sent or stored on this iPhone. Share this page again."))
        }
        if report.notSent > 0 {
            lines.append(String(localized: "\(report.notSent) plots were not sent. Open DuomoGrid, go to Settings, “This phone”, “Change connection”, then share this page again."))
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
        // docs/design/DESIGN.md shows rentals and plots as not scored.
        let unscored = card.kind != .buy
        score = unscored ? String(localized: "Not scored") : figures.score.map(String.init)
        verdict = unscored || figures.score == nil ? nil : figures.verdict.map(Self.localized(verdict:))
        month = figures.monthlyTotalEur.map(Listing.euros)
        limit = limitDeltaEur.map { delta in
            let amount = Listing.euros(abs(delta))
            return delta < 0 ? String(localized: "\(amount) over") : String(localized: "\(amount) under")
        }
        overLimit = (limitDeltaEur ?? 0) < 0
        if score == nil && month == nil { return nil }
    }

    /// The verdict words of `analyze.ts`, which are also their keys in the String Catalog.
    static let verdicts: Set = ["workable", "worth a look", "mixed", "careful"]

    /// A verdict the app does not know is shown as it came.
    private static func localized(verdict: String) -> String {
        verdicts.contains(verdict) ? String(localized: String.LocalizationValue(verdict)) : verdict
    }
}
