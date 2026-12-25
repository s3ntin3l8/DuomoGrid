import Foundation

/// What the share sheet shows from the server's answer to a save. A figure the server did not send stays nil.
public struct ServerFigures: Equatable, Sendable {
    public let id: String
    public let score: Int?
    public let verdict: String?
    public let monthlyTotalEur: Double?

    public init(id: String, score: Int? = nil, verdict: String? = nil, monthlyTotalEur: Double? = nil) {
        self.id = id
        self.score = score
        self.verdict = verdict
        self.monthlyTotalEur = monthlyTotalEur
    }

    /// The listing in the answer to `POST /listings`. Nil when the answer does not carry one.
    init?(json: [String: Any]?) {
        guard let id = json?["id"] as? String, !id.isEmpty else { return nil }
        let analysis = json?["analysis"] as? [String: Any]
        let verdict = analysis?["verdict"] as? String ?? ""
        self.init(
            id: id,
            score: (analysis?["score"] as? NSNumber)?.intValue,
            verdict: verdict.isEmpty ? nil : verdict,
            monthlyTotalEur: (analysis?["monthlyTotal"] as? NSNumber)?.doubleValue
        )
    }
}
