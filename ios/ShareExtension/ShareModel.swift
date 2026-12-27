import CoreGraphics
import DuomoShared
import Foundation
import WebKit

/// One run of the share sheet: read the payload, capture the listing, save it.
@MainActor
final class ShareModel: NSObject, ObservableObject {
    @Published private(set) var state = ShareState.working(saving: false)
    /// What happened to the listings that were waiting in the outbox.
    @Published private var outboxReport: Outbox.Report?
    /// Set when a shared link has to be loaded. The view shows it: a portal may want a consent or a check.
    @Published private(set) var webView: WKWebView?
    @Published private(set) var canCapture = false
    /// The shared exposé's address without its scheme, for the bar above the page.
    @Published private(set) var address = ""
    @Published private(set) var thumbnail: CGImage?
    @Published private(set) var isRetrying = false
    /// A development area waiting for the press on Save.
    private(set) var areaOffer: Area?
    /// The captured listing, from the moment it is read.
    private var captured: Listing?

    private let keychain: KeychainStore
    private let outbox: Outbox
    private let sinkFactory: (Pairing) -> ListingSink
    /// For the photo and the budget of the saved sheet.
    private let fetchSession: URLSession
    private let openApp: (URL, @escaping (Bool) -> Void) -> Void
    private let completeRequest: () -> Void
    private var closed = false
    private var pairing: Pairing?
    private var session = CaptureSession()
    private var loop: Task<Void, Never>?
    /// The send of what waited in the outbox, done before a report so it cannot clear the mark afterwards.
    private var flushing: Task<Void, Never>?

    private let extractSource: String = Bundle.main.url(forResource: "extract", withExtension: "js")
        .flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""

    init(
        keychain: KeychainStore = AppGroup.keychain,
        outbox: Outbox = AppGroup.outbox,
        sinkFactory: @escaping (Pairing) -> ListingSink = { ServerSink(pairing: $0) },
        fetchSession: URLSession = ServerSink.defaultSession,
        openApp: @escaping (URL, @escaping (Bool) -> Void) -> Void = { _, opened in opened(false) },
        completeRequest: @escaping () -> Void
    ) {
        self.keychain = keychain
        self.outbox = outbox
        self.sinkFactory = sinkFactory
        self.fetchSession = fetchSession
        self.openApp = openApp
        self.completeRequest = completeRequest
    }

    /// Whether the sheet shows Save N plots.
    var offersPlots: Bool { areaOffer != nil }

    /// The line about the outbox. A listing kept for later has its own count of what waits.
    var outboxNote: String? {
        guard var report = outboxReport else { return nil }
        if state.waitingText != nil { report.waiting = 0 }
        return report.summary
    }

    /// Set when the app could not be opened from the sheet.
    @Published private(set) var openFailed = false

    func openListing(_ id: String) {
        guard let url = DeskLink.appURL(listingId: id) else { return }
        openApp(url) { [weak self] opened in
            if opened { self?.done() } else { self?.openFailed = true }
        }
    }

    func done() {
        close()
        completeRequest()
    }

    /// The sheet is gone. iOS may keep the process, so a running capture must not save afterwards. A save already
    /// under way is in the outbox.
    func close() {
        closed = true
        loop?.cancel()
        webView?.stopLoading()
    }

    func start(_ providers: [NSItemProvider]) {
        pairing = keychain.load()
        if let blocked = ShareState.forPairing(pairing) {
            state = blocked
            return
        }
        guard let pairing else { return }
        flushing = Task { outboxReport = await outbox.flush(through: sinkFactory(pairing)) }
        Task {
            switch await SharedPayload.read(providers) {
            case .page(.listing(let listing)):
                await save(listing)
            case .page(.area(let area)):
                offer(area)
            case .page(.gone(let gone)):
                await report(gone)
            case .page(.refused(let reason)):
                state = .unreadable(reason: reason)
            case .link(let url):
                load(url)
            case .unusable(let message):
                state = .blocked(.noLink(message))
            }
        }
    }

    private func load(_ url: URL) {
        let view = WKWebView(frame: .zero)
        view.navigationDelegate = self
        webView = view
        canCapture = true
        show(address: url)
        state = .working(saving: false)
        view.load(URLRequest(url: url))
    }

    func capture() {
        guard session.beginEvaluation() else { return }
        state = .working(saving: false)
        Task { await evaluate(manual: true) }
    }

    private func evaluate(manual: Bool) async {
        guard let webView else { return }
        let extraction = await webView.duomoExtract(source: extractSource)
        await act(session.result(extraction, manual: manual))
    }

    private func startLoop() {
        loop?.cancel()
        loop = Task {
            while !Task.isCancelled, session.isLooping {
                if session.beginEvaluation() {
                    await evaluate(manual: false)
                } else {
                    await act(session.tickSkipped())
                }
                try? await Task.sleep(for: .seconds(1))
            }
        }
    }

    private func act(_ next: CaptureSession.Next) async {
        guard !closed else { return }
        switch next {
        case .save(let listing):
            canCapture = false
            await save(listing)
        case .offer(let area):
            canCapture = false
            offer(area)
        case .report(let gone):
            canCapture = false
            await report(gone)
        case .retry:
            state = .working(saving: false)
        case .gaveUp(let reason):
            state = .unreadable(reason: reason)
        case .refused(let reason):
            // While the loop still reads the page, one miss of Read now says nothing yet.
            if !session.isLooping { state = .unreadable(reason: reason) }
        case .ignore:
            break
        }
    }

    private func save(_ listing: Listing) async {
        guard let pairing, !pairing.token.isEmpty else { return }
        let card = ListingCard(listing: listing)
        captured = listing
        if let url = card.pageURL, address.isEmpty { show(address: url) }
        state = .working(saving: true)
        loadThumbnail(card)
        let result = await outbox.submit(listing, through: sinkFactory(pairing))
        await finish(result, card: card, pairing: pairing)
    }

    /// A failed report is not kept: the page may be read again, or the link shared again.
    private func report(_ gone: GoneListing) async {
        guard let pairing, !pairing.token.isEmpty else { return }
        state = .reporting
        await flushing?.value
        guard !closed else { return }
        let result = await sinkFactory(pairing).reportOffline(gone.identity)
        if case .saved = result {} else { offerCapture() }
        state = .forReport(result, reason: gone.reason)
    }

    /// The press on Try now: send this listing again, then whatever else waits.
    func tryNow() async {
        guard case .queued(let card, _, _) = state, let listing = captured, let pairing, !isRetrying else { return }
        isRetrying = true
        defer { isRetrying = false }
        let sink = sinkFactory(pairing)
        let result = await outbox.submit(listing, through: sink)
        if case .saved = result { outboxReport = await outbox.flush(through: sink) }
        await finish(result, card: card, pairing: pairing)
    }

    private func finish(_ result: SaveResult, card: ListingCard, pairing: Pairing) async {
        if case .rejected = result { offerCapture() }
        if case .notStored = result { offerCapture() }
        let waiting = await outbox.pending().count
        state = .forResult(result, card: card, waiting: waiting)
        if case .saved(_, let figures?) = result { loadLimit(card, figures: figures, pairing: pairing) }
    }

    private func loadThumbnail(_ card: ListingCard) {
        guard let url = card.photoURL else { return }
        Task {
            thumbnail = await ShareFetch.thumbnail(url, pixels: Int(Theme.thumbnail) * 3, session: fetchSession)
        }
    }

    /// The answer to a save does not carry the budget, so it is read afterwards and fills the third column.
    private func loadLimit(_ card: ListingCard, figures: ServerFigures, pairing: Pairing) {
        guard let monthly = figures.monthlyTotalEur else { return }
        Task {
            let budget = await ShareFetch.budget(pairing, session: fetchSession)
            guard let delta = ShareState.limitDelta(budgetEur: budget, monthlyTotalEur: monthly),
                  case .saved(card, let created, figures, nil) = state
            else { return }
            state = .saved(card, created: created, figures: figures, limitDeltaEur: delta)
        }
    }

    private func show(address url: URL) {
        let host = url.host() ?? ""
        address = (host.hasPrefix("www.") ? String(host.dropFirst(4)) : host) + url.path()
    }

    /// Show the area and wait: nothing is saved before the press. An area without available plots offers nothing.
    private func offer(_ area: Area) {
        areaOffer = area.listings.isEmpty ? nil : area
        state = .area(title: area.title, available: area.listings.count, skipped: area.skipped)
    }

    /// The press on Save N plots.
    func savePlots() async {
        guard let area = areaOffer, let pairing, !pairing.token.isEmpty else { return }
        areaOffer = nil
        let total = area.listings.count
        state = .savingPlots(title: area.title, current: 1, total: total)
        let report = await outbox.submitAll(
            area.listings,
            through: sinkFactory(pairing),
            leaving: { [weak self] in await self?.closed ?? true },
            progress: { [weak self] current in
                await self?.show(.savingPlots(title: area.title, current: current, total: total))
            }
        )
        state = .plotsDone(title: area.title, report: report)
    }

    private func show(_ next: ShareState) {
        state = next
    }

    /// Nothing was saved, so a loaded page may be captured again.
    private func offerCapture() {
        session.saveRejected()
        canCapture = webView != nil
    }
}

extension ShareModel: WKNavigationDelegate {
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction
    ) async -> WKNavigationActionPolicy {
        // A portal's app links and custom schemes go nowhere.
        let scheme = navigationAction.request.url?.scheme?.lowercased() ?? ""
        return ["http", "https", "about", "blob", "data"].contains(scheme) ? .allow : .cancel
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        session.pageStarted()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if session.pageFinished() { startLoop() }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        // A cancelled navigation is the policy above, or a redirect replacing the load.
        if (error as NSError).code == NSURLErrorCancelled { return }
        // A later navigation must not replace what the sheet says about a capture already handed on.
        if !canCapture { return }
        state = .unreadable(reason: String(localized: "The page did not load: \(error.localizedDescription)"))
    }
}
